import { profilePerformance, isMissingGhostAccelerationRead, type Performance, type SpeedRow } from '../lib/profilePerformance';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Screen } from '../street/social/RankingUI';
import { pendingConsentWrite, privacyReturn, withConsentWrite } from '../lib/rankingPrivacy';
import { podiumEnabled } from '../db/sprintPages';
import PodiumConsent from './PodiumConsent';
import '../street/ui/aero.css';
import '../styles/rankingPrivacy.css';
import {
  Activity, ArrowLeft, ChevronDown, Copy, Dna, Headphones,
  Dumbbell, Footprints, Gauge,
  Pencil, Settings, Shield, ShieldAlert, ShieldCheck, Shirt,
  Target, Trophy, UserRound, Zap,
} from 'lucide-react';
import Nav from '../street/ui/Nav';
import Runner, { useSavedOutfit } from '../street/motion/Runner';
import { choices } from '../street/motion/settings';
import AccountDetailsPanel from '../components/profile/AccountDetailsPanel';
import type { UseSupabaseUserReturn } from '../hooks/useSupabaseUser';
import IosBuildInfo from '../components/ui/IosBuildInfo';
import LegalLinks from '../components/legal/LegalLinks';
import { confirmMutationIdentity } from '../lib/accountMutationGuard';
import { withRequestDeadline } from '../lib/requestDeadline';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { createStatsGoalRequests } from '../lib/statsGoalRequests';
import { accountRow } from '../lib/accountRow';
import { accountAuthTransport, supabase } from '../lib/supabaseClient';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { completeStatisticsEnabled } from '../lib/completeStatisticsMode';
import { formatRaceTime, personalBest50, hasUniqueOwnedHistoryRows } from '../lib/runnerHistory';
import '../styles/accountProfile.css';
import { isSprintDistance, SPRINT_DISTANCES } from '../lib/sprintDistance';
import { runnerMedals } from '../lib/runnerMedals';

/**
 * Runner profile: all customizations are private Supabase Auth user metadata.
 * This data never authorizes actions and is not published in leaderboards.
 * Public ranking consent remains in public.users.leaderboard_opt_in.
 */
type Avatar = 'original' | 'arcade' | 'classic' | 'zak' | 'zoe';
const AVATARS: readonly Avatar[] = ['original', 'arcade', 'classic', 'zak', 'zoe'];
type RunnerProfile = {
  birthYear: string;
  gender: string;
  heightCm: string;
  weightKg: string;
  avatar: Avatar;
  bio: string;
  focus: string;
  focusDone: boolean;
  runningStyle: string;
  shoeType: string;
};
type Pane = 'account' | 'privacy' | 'editor' | 'dna' | 'equipment' | 'training' | 'goals' | 'badges' | 'bio' | null;
const EMPTY_PROFILE: RunnerProfile = {
  birthYear: '', gender: '', heightCm: '', weightKg: '',
  avatar: 'original', bio: '', focus: '', focusDone: false,
  runningStyle: '', shoeType: '',
};
const EMPTY_PERFORMANCE: Performance = { speed: null, acceleration: null, stride: null, cadence: null };
const avatarImages: Record<Avatar, string> = {
  original: '/runnit-profile-avatar.avif',
  arcade: '/runnit-home-half-face-v2.avif',
  classic: '/runnit-launch-portrait.avif',
  zak: '/runnit-legends-zak-photo.webp',
  zoe: '/runnit-legends-zoe-photo.webp',
};
const avatarNames: Record<Avatar, string> = {
  original: 'ORIGINAL', arcade: 'ARCADE', classic: 'CLASSIC', zak: 'ZAK', zoe: 'ZOE',
};
const labelForPane: Record<Exclude<Pane, null>, string> = {
  account: 'KONTO & EINSTELLUNGEN',
  privacy: 'PRIVATSPHÄRE',
  editor: 'RUNNER EDITOR',
  dna: 'RUNNER-DNA',
  equipment: 'AUSRÜSTUNG',
  training: 'TRAINING',
  goals: 'ZIELE & FOKUS',
  badges: 'BADGES',
  bio: 'RUNNER-BIO',
};
function profileFromMetadata(metadata: unknown): RunnerProfile {
  if (!metadata || typeof metadata !== 'object') return { ...EMPTY_PROFILE };
  const raw = (metadata as Record<string, unknown>).runnit_profile_v1;
  if (!raw || typeof raw !== 'object') return { ...EMPTY_PROFILE };
  const data = raw as Record<string, unknown>;
  const str = (key: keyof RunnerProfile, max: number) =>
    typeof data[key] === 'string' ? (data[key] as string).slice(0, max) : '';
  const avatar = data.avatar;
  return {
    birthYear: str('birthYear', 4),
    gender: str('gender', 24),
    heightCm: str('heightCm', 6),
    weightKg: str('weightKg', 6),
    avatar: avatar === 'arcade' || avatar === 'classic' || avatar === 'zak' || avatar === 'zoe' ? avatar : 'original',
    bio: str('bio', 180),
    focus: str('focus', 100),
    focusDone: data.focusDone === true,
    runningStyle: str('runningStyle', 40),
    shoeType: str('shoeType', 40),
  };
}
function formatMetric(value: number | null, unit: string, precision = 1): string {
  return value === null ? '—' : value.toFixed(precision).replace('.', ',') + ' ' + unit;
}
function bmiFor(profile: RunnerProfile): number | null {
  const height = Number(profile.heightCm.replace(',', '.')) / 100;
  const weight = Number(profile.weightKg.replace(',', '.'));
  return Number.isFinite(height) && height >= .8 && height <= 2.5 &&
    Number.isFinite(weight) && weight >= 20 && weight <= 300 ?
    weight / (height * height) : null;
}
function validateProfile(p: RunnerProfile): string | null {
  const height = Number(p.heightCm.replace(',', '.'));
  const weight = Number(p.weightKg.replace(',', '.'));
  const year = Number(p.birthYear);
  if (p.heightCm && (!Number.isFinite(height) || height < 80 || height > 250))
    return 'Die Größe muss zwischen 80 und 250 cm liegen.';
  if (p.weightKg && (!Number.isFinite(weight) || weight < 20 || weight > 300))
    return 'Das Gewicht muss zwischen 20 und 300 kg liegen.';
  if (p.birthYear && (!/^\d{4}$/.test(p.birthYear) || year < 1900 || year > new Date().getFullYear()))
    return 'Bitte gib ein gültiges Geburtsjahr ein.';
  if (p.bio.length > 180 || p.focus.length > 100) return 'Text ist zu lang.';
  return null;
}
type HubSection = 'identity' | 'style' | 'dna' | 'training' | 'badges';
const hubSections = [
  { id: 'identity', label: 'IDENTITÄT', Icon: UserRound },
  { id: 'style', label: 'STYLE', Icon: Shirt },
  { id: 'dna', label: 'DNA', Icon: Dna },
  { id: 'training', label: 'TRAINING', Icon: Dumbbell },
  { id: 'badges', label: 'BADGES', Icon: Trophy },
] as const;

import AudioSettings from '../components/ui/AudioSettings';

export default function ProfileScreen({ auth }: { auth: UseSupabaseUserReturn }) {
  const [query] = useSearchParams();
  if (auth.user && query.get('classic') === '1' && query.get('privacy') === 'ranking') {
    return <RankingPrivacy auth={auth} back={privacyReturn(query)}/>;
  }
  return <ProfileHub auth={auth}/>;
}

// Guests have a local outfit but no private measurement history.
function GuestKit() {
  const {saved} = useSavedOutfit();
  if (!saved) return <p className="rp-hub-measurement-error" role="status">Gast-Look nicht verfügbar. Im Creator erneut laden.</p>;
  const columns = [
    [['hair', 'Haare'], ['top', 'Oberteil'], ['shoes', 'Schuhe']],
    [['accessory', 'Extras'], ['build', 'Körper'], ['legs', 'Hose']],
  ] as const;
  return <>{columns.map((items, index) => (
    <div key={index} className={'rp-hub-callouts rp-hub-callouts-' + (index ? 'right' : 'left')}>
      {items.map(([field, label]) => (
        <div key={field} className="rp-hub-callout">
          <span>{label}</span><strong>{choices[field][saved[field]]}</strong>
        </div>
      ))}
    </div>
  ))}</>;
}

function ProfileHub({ auth }: { auth: UseSupabaseUserReturn }) {
  const { user, loading, signOut, updateDisplayName, changePassword, beginAccountMutation } = auth;
  const completeMode = completeStatisticsEnabled(import.meta.env.VITE_COMPLETE_STATISTICS_ENABLED, import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED);
  const history = useRunnerHistory(user?.id, completeMode, user?.sessionSignal);
  const [profile, setProfile] = useState<RunnerProfile>({ ...EMPTY_PROFILE });
  const [draft, setDraft] = useState<RunnerProfile>({ ...EMPTY_PROFILE });
  const [profileLoading, setProfileLoading] = useState(Boolean(user?.id));
  const [profileReadError, setProfileReadError] = useState(false);
  const [performance, setPerformance] = useState<Performance>(EMPTY_PERFORMANCE);
  const [performanceError, setPerformanceError] = useState(false);
  const [pane, setPane] = useState<Pane>(null);
  const [activeSection, setActiveSection] = useState<HubSection>('identity');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const { optedIn, consentLoading, consentSaving, consentError, refreshConsent, saveConsent } = useRankingConsent(auth, pane);
  const profileRequests = useRef(createStatsGoalRequests());

  useLayoutEffect(() => {
    const gate = profileRequests.current;
    gate.open();
    setSaving(false);
    return () => gate.close();
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setProfile({ ...EMPTY_PROFILE });
      setDraft({ ...EMPTY_PROFILE });
      setPerformance(EMPTY_PERFORMANCE);
      setPerformanceError(false);
      setProfileLoading(false);
      setProfileReadError(false);
      return;
    }
    // Never show the previous signed-in runner's private information while
    // a newly authenticated session is loading.
    setProfile({ ...EMPTY_PROFILE });
    setDraft({ ...EMPTY_PROFILE });
    setPerformance(EMPTY_PERFORMANCE);
    setProfileLoading(true);
    setProfileReadError(false);
    setPerformanceError(false);
    const controller = new AbortController();
    let initialComplete = false;
    void (async () => {
      const [identity, duels, initialGhosts] = await Promise.all([
        withRequestDeadline(() => supabase.auth.getUser(), 15000, controller.signal),
        completeMode ? null : withRequestDeadline(signal => supabase.from('duel_results').select('duel_id,user_id,max_speed_mps,max_accel_mps2,step_length_m_avg,steps_count,time_ms,metrics_json,duels!inner(target_distance_m)')
          .eq('user_id', user.id).in('duels.target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('duel_id', { ascending: false }).limit(200).abortSignal(signal), 15000, controller.signal),
        completeMode ? null : withRequestDeadline(signal => supabase.from('ghost_run_sessions').select('id,user_id,max_speed_mps,steps_count,elapsed_ms,observed_distance_m,motion_permission,target_distance_m,motion_samples,motion_gaps,interrupted,max_accel_mps2')
          .eq('user_id', user.id).eq('run_state', 'finished').in('target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(200).abortSignal(signal), 15000, controller.signal),
      ]);
      if (!active) return;
      if (!identity.error && identity.data.user?.id === user.id) {
        const loaded = profileFromMetadata(identity.data.user.user_metadata);
        setProfile(loaded);
        setDraft(loaded);
      } else { setProfileReadError(true); }
      setProfileLoading(false);
      initialComplete = true;
      // Complete mode owns performance in the history hook; keep only the independent identity read here.
      if (completeMode) return;
      if (!duels || !initialGhosts) throw new Error('Missing bounded performance response');
      // Older backends may not have the optional staged column yet.
      const ghosts = isMissingGhostAccelerationRead(initialGhosts.status, initialGhosts.error)
        ? await withRequestDeadline(signal => supabase.from('ghost_run_sessions').select('id,user_id,max_speed_mps,steps_count,elapsed_ms,observed_distance_m,motion_permission,target_distance_m,motion_samples,motion_gaps,interrupted')
          .eq('user_id', user.id).eq('run_state', 'finished').in('target_distance_m', SPRINT_DISTANCES).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(200).abortSignal(signal), 15000, controller.signal)
        : initialGhosts;
      if (!active) return;
      // Use the same ownership and uniqueness contract as private runner history.
      // A malformed list is not a confirmed empty measurement history.
      if (duels.error || ghosts.error || !Array.isArray(duels.data) || !Array.isArray(ghosts.data) ||
          !hasUniqueOwnedHistoryRows(duels.data, 'duel_id', user.id) ||
          !hasUniqueOwnedHistoryRows(ghosts.data, 'id', user.id)) {
        setPerformanceError(true);
        return;
      }
      // Use the configured target, never the measured GPS distance. Guard
      // the bounded response too, before deriving any personal maxima.
      const duelRows = duels.data.filter(({duels:target}) => target && typeof target === 'object' &&
        'target_distance_m' in target && isSprintDistance(target.target_distance_m)) as SpeedRow[];
      const ghostRows = ghosts.data.filter(row => isSprintDistance(row.target_distance_m)) as SpeedRow[];
      setPerformance(profilePerformance(duelRows, ghostRows));
    })().catch(() => {
      if (!active) return;
      controller.abort();
      setPerformanceError(true);
      if (!initialComplete) {
        setProfileReadError(true);
        setProfileLoading(false);
      }
    });
    return () => { active = false; controller.abort(); };
  }, [user?.id]);

  const changePane = useCallback((next: Pane) => {
    // Closing remains possible even if the transport never settles.
    if (next !== null && !profileRequests.current.canRefresh()) return false;
    setPane(next);
    return true;
  }, []);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const modalOpen = pane !== null;
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!modalOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [modalOpen]);
  useLayoutEffect(() => {
    // Switching panes keeps the original opener for native focus restoration.
    if (pane) closeRef.current?.focus();
  }, [pane]);

  const open = (next: Exclude<Pane, null>) => {
    if (!changePane(next)) return;
    setDraft({ ...profile });
    setError(null);
    setNotice('');
  };
  const editDraft = (next: RunnerProfile) => {
    if (profileRequests.current.canRefresh()) setDraft(next);
  };
  const saveProfile = useCallback(async (next: RunnerProfile, closeOnSuccess = false) => {
    if (!user?.id) { setError('Melde dich an, um dein Profil zu speichern.'); return false; }
    const validation = validateProfile(next);
    if (validation) { setError(validation); return false; }
    if (saving || profileLoading || profileReadError) return false;
    const write = profileRequests.current.beginSave();
    if (!write) return false;
    setSaving(true); setError(null);
    try {
      const assertCurrent = beginAccountMutation();
      await confirmMutationIdentity(user.id, assertCurrent, async () => {
        const { data, error } = await supabase.auth.getUser();
        return error ? null : data.user?.id ?? null;
      });
      if (!write.current()) return false;
      assertCurrent();
      const { data, error: saveError } = await accountAuthTransport.run(user.id, user.sessionSignal, () => {
        assertCurrent();
        if (!write.current()) throw new Error('Profile form closed');
      },
        () => supabase.auth.updateUser({
          data: { runnit_profile_v1: next },
        }));
      if (!write.current()) return false;
      assertCurrent();
      if (saveError || data.user?.id !== user.id) throw saveError || new Error('profile');
      setProfile(next); setDraft(next); setNotice('Profil gespeichert.');
      // Close the submitting dialog while the write gate still excludes new panes.
      if (closeOnSuccess) setPane(null);
      return true;
    } catch {
      if (write.current()) setError('Speichern konnte nicht bestätigt werden. Bitte prüfe deine Anmeldung.');
      return false;
    } finally { if (write.current()) { write.finish(); setSaving(false); } }
  }, [user?.id, saving, profileLoading, profileReadError, beginAccountMutation]);

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveProfile(draft, true);
  }
  async function toggleGoal() {
    if (!profile.focus.trim()) { open('goals'); return; }
    await saveProfile({ ...profile, focusDone: !profile.focusDone });
  }
  const bmi = useMemo(() => bmiFor(profile), [profile]);
  const name = loading ? 'LADEN …' : user?.displayName || 'GAST';
  const isGuest = !user;
  const copyRunnerId = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setNotice('Runner-ID kopiert.');
    } catch {
      setNotice('Kopieren nicht möglich. Bitte nutze die Kontoeinstellungen.');
    }
  };
  const historyAvailable = Boolean(user) && !history.loading && !history.error && (!completeMode || history.statisticsComplete);
  const lastSprint = historyAvailable
    ? history.ghostSessions.find(run => run.run_state === 'finished' && isSprintDistance(run.target_distance_m))
    : null;
  const completedDuels = historyAvailable ? String(history.totals.completedDuels) : '—';
  const personalBest = historyAvailable ? personalBest50(history.totals) : {timeMs:null,mode:null};
  const best50 = formatRaceTime(personalBest.timeMs);
  const displayedPerformance = completeMode ? (historyAvailable ? history.completePerformance ?? EMPTY_PERFORMANCE : EMPTY_PERFORMANCE) : performance;
  const speedLabel = formatMetric(displayedPerformance.speed === null ? null : displayedPerformance.speed * 3.6, 'km/h');
  const accelerationLabel = formatMetric(displayedPerformance.acceleration, 'm/s²', 2);
  const strideLabel = formatMetric(displayedPerformance.stride, 'm', 2);
  const cadenceLabel = formatMetric(displayedPerformance.cadence, 'spm', 0);
  return (
    <main className="rp-screen rp-hub" data-account={user ? "runner" : "guest"}>
      <div className="rp-background" aria-hidden="true" />
      <div className="rp-stage rp-hub-layout">

        <header className="rp-hub-topbar" aria-label="RUNNIT Profil">
          <Link to="/profile" className="rp-hub-top-action" aria-label="Zurück zum Profil"><ArrowLeft aria-hidden="true" /></Link>
          <img src="/street/wordmark.svg" alt="RUNNIT" className="rp-hub-logo" />
          <span className="rp-hub-heading">{user ? 'Konto' : 'Profil'}</span>
          <button type="button" className="rp-hub-top-action" onClick={() => open('account')} aria-label="Kontoeinstellungen öffnen"><Settings aria-hidden="true" /></button>
        </header>

        <section className="rp-hub-identity" aria-label="Runner-Identität">
          <Runner userId={user?.id} portrait className="rp-hub-avatar" />
          <div className="rp-hub-identity-info">
            <strong className="rp-hub-name">{name}</strong>
            <span>{user ? 'ANGEMELDETER RUNNER' : 'GASTMODUS'}</span>
          </div>
          <Link to="/runner" className="rp-hub-icon-button" aria-label="Runner im Creator bearbeiten"><Shirt aria-hidden="true" /></Link>
        </section>


        <section className="rp-hub-hero" aria-label={user ? 'Runner und Laufwerte' : 'Mein Gast-Look'}>
          {user ? <>
            <svg className="rp-hub-lines" viewBox="0 0 360 400" preserveAspectRatio="none"
              focusable="false" aria-hidden="true">
              <polyline points="89,77 121,77 159,113" />
              <polyline points="89,192 128,192 157,222" />
              <polyline points="89,315 125,315 157,318" />
              <polyline points="271,77 239,77 204,113" />
              <polyline points="271,192 234,192 207,222" />
              <polyline points="271,315 239,315 204,318" />
            </svg>
            <svg className="rp-hub-anchors" viewBox="0 0 360 400" preserveAspectRatio="none"
              focusable="false" aria-hidden="true">
              {[[159,113],[157,222],[157,318],[204,113],[207,222],[204,318]].map(([cx,cy],index) =>
                <circle key={index} cx={cx} cy={cy} r="3.2" />)}
            </svg>
            <div className="rp-hub-callouts rp-hub-callouts-left" aria-label="Leistung links">
              <div className="rp-hub-callout"><Gauge aria-hidden="true" /><span>TOP-SPEED</span><strong>{speedLabel}</strong></div>
              <div className="rp-hub-callout"><Footprints aria-hidden="true" /><span>SCHRITTLÄNGE</span><strong>{strideLabel}</strong></div>
              <div className="rp-hub-callout"><Trophy aria-hidden="true" /><span>{personalBest.mode === 'ghost' ? 'GHOST 50 M' : personalBest.mode === 'duel' ? '1V1 50 M' : 'BESTZEIT 50 M'}</span><strong>{best50}</strong></div>
            </div>
          </> : <GuestKit/>}
          <div className="rp-hologram-wrap rp-hub-runner rp-art-mode rp-hub-runner-static">
            <div className="rp-hub-ring" aria-hidden="true" />
            <div className="rp-holo-stage rp-holo-stage-static">
              <div className="rp-holo-center rp-holo-center-static">
                <Runner userId={user?.id} className="rp-account-runner" />
              </div>
              <div className="rp-scan-line" aria-hidden="true" />
            </div>
            <div className="rp-plinth" aria-hidden="true" />
          </div>
          {user && <>
            <div className="rp-hub-callouts rp-hub-callouts-right" aria-label="Leistung rechts">
              <div className="rp-hub-callout"><Zap aria-hidden="true" /><span>TOP-BESCHL.</span><strong>{accelerationLabel}</strong></div>
              <div className="rp-hub-callout"><Activity aria-hidden="true" /><span>SCHRITTFREQ.</span><strong>{cadenceLabel}</strong></div>
              <div className="rp-hub-callout"><Target aria-hidden="true" /><span>DUELLE</span><strong>{completedDuels}</strong></div>
            </div>
            {(performanceError || history.error) && <p className="rp-hub-measurement-error" role="status">Einige Messwerte sind gerade nicht verfügbar.</p>}
            <small className="rp-hub-beta">GEMESSENE WERTE · BETA</small>
          </>}
        </section>


        <nav className="rp-hub-tabs" role="tablist" aria-label="Profilbereiche">
          {hubSections.map(({ id, label, Icon }, index) => (
            <button id={'rp-hub-tab-' + id} key={id} role="tab" type="button"
              aria-controls="rp-hub-panel" aria-selected={activeSection === id}
              tabIndex={activeSection === id ? 0 : -1}
              className={activeSection === id ? 'is-active' : ''}
              onClick={() => setActiveSection(id)}
              onKeyDown={(event) => {
                const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? hubSections.length - 1 :
                  direction ? (index + direction + hubSections.length) % hubSections.length : -1;
                if (nextIndex >= 0) {
                  event.preventDefault();
                  const next = hubSections[nextIndex].id;
                  setActiveSection(next);
                  document.getElementById('rp-hub-tab-' + next)?.focus();
                }
              }}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>

        <section id="rp-hub-panel" className="rp-hub-detail" role="tabpanel"
          tabIndex={0} aria-labelledby={'rp-hub-tab-' + activeSection}>
          {activeSection === 'identity' && (!user ? (
            <div className="rp-hub-guest">
              <div className="rp-hub-detail-head"><h2>RUNNER-ID</h2><span>GASTMODUS</span></div>
              <p>Deine Runner-ID, Bio und Kontodaten erscheinen hier nach der Anmeldung.</p>
              <Link to="/login?next=%2Fprofile" className="rp-hub-guest-login">
                <UserRound size={15} /> ANMELDEN / REGISTRIEREN
              </Link>
            </div>
          ) : <>
            {lastSprint && <Link className="profile-recent-sprint" to="/stats?history=1">
              <span>Letzter Sprint · {lastSprint.target_distance_m} m</span>
              <strong>{formatRaceTime(lastSprint.elapsed_ms)} ›</strong>
            </Link>}
            <div className="rp-hub-detail-head">
              <h2>RUNNER-ID</h2>
              <button type="button" onClick={() => open('account')}><Settings size={15} /> KONTO</button>
            </div>
            <div className="rp-hub-id-strip">
              <span>{'R-' + user.id.slice(0, 8).toUpperCase()}</span>
              <button type="button" onClick={() => { void copyRunnerId(); }}
                aria-label="Vollständige Runner-ID kopieren"><Copy size={14} /> KOPIEREN</button>
            </div>
            <div className="rp-hub-detail-copy rp-hub-bio-display">
              <div><strong>RUNNER-BIO</strong><p>{profileLoading ? 'Lädt …' : profile.bio || 'Noch keine Bio hinterlegt.'}</p></div>
              <button type="button" onClick={() => open('bio')} aria-label="Runner-Bio bearbeiten"><Pencil size={16} /></button>
            </div>
            <button type="button" className="rp-hub-text-action" onClick={() => open('privacy')}><ShieldCheck size={15} /> RANGLISTEN-DATENSCHUTZ</button>
          </>)}
          {activeSection === 'style' && <>
            {user && <div className="rp-hub-detail-head"><h2>RUNNER STYLE</h2><span>DEIN LOOK</span></div>}
            <div className="rp-hub-style-layout">
              <div className="rp-hub-style-details">
                <Link to="/runner" className="aero-button rp-account-creator"><Shirt size={16} aria-hidden="true" /> Runner Creator</Link>
                {user && <>
                  <button type="button" onClick={() => open('equipment')}><Footprints size={15} /> AUSRÜSTUNG</button>
                  <small>SCHUHE: {profile.shoeType || 'Keine Angabe'}</small>
                  <button type="button" onClick={() => open('editor')}><Pencil size={15} /> Profilbild bearbeiten</button>
                </>}
              </div>
            </div>
            <p className="rp-hub-mininote">{user
              ? 'Dein Profilbild ist unabhängig vom Runner im Replay. Im Creator kannst du deinen Look im Konto sichern.'
              : 'Dein Gast-Look bleibt auf diesem Gerät und ist von deinem Konto getrennt.'}</p>
          </>}
          {activeSection === 'dna' && <>
            <div className="rp-hub-detail-head"><h2>RUNNER-DNA</h2><button type="button" onClick={() => open('dna')}><Pencil size={15} /> BEARBEITEN</button></div>
            <div className="rp-hub-data-grid">
              <span>GEBURTSJAHR <strong>{profile.birthYear || '—'}</strong></span>
              <span>GESCHLECHT <strong>{profile.gender || '—'}</strong></span>
              <span>GRÖSSE <strong>{profile.heightCm ? profile.heightCm + ' cm' : '—'}</strong></span>
              <span>GEWICHT <strong>{profile.weightKg ? profile.weightKg + ' kg' : '—'}</strong></span>
              <span>BMI <strong>{bmi === null ? '—' : bmi.toFixed(1).replace('.', ',')}</strong></span>
            </div>
            <p className="rp-hub-mininote">Freiwillige Körperdaten · BMI rechnerisch, kein Körperscan.</p>
          </>}
          {activeSection === 'training' && <>
            <div className="rp-hub-detail-head"><h2>TRAINING & ZIELE</h2><button type="button" onClick={() => open('training')}><Dumbbell size={15} /> TRAINING</button></div>
            <div className="rp-hub-detail-inline"><span>LAUFSTIL</span><strong>{profile.runningStyle || 'Keine Angabe'}</strong></div>
            <div className="rp-hub-detail-copy">
              <label><input type="checkbox" checked={profile.focusDone} disabled={isGuest || !profile.focus || saving || profileLoading || profileReadError}
                aria-label="Persönliches Ziel als erledigt markieren" onChange={() => { void toggleGoal(); }} />
                <span>{profile.focus || 'Noch kein Ziel gesetzt'}</span></label>
              <button type="button" onClick={() => open('goals')} aria-label="Ziel bearbeiten"><Pencil size={16} /></button>
            </div>
            <div className="rp-hub-detail-actions">
              <Link to="/calibration"><Footprints size={16} /> SCHRITTLÄNGE KALIBRIEREN</Link>
              <Link to="/stats?history=1"><Activity size={16} /> LAUFHISTORIE</Link>
              <button type="button" onClick={() => open('training')}><Gauge size={16} /> LABORE & TESTS</button>
            </div>
          </>}
          {activeSection === 'badges' && <>
            <div className="rp-hub-detail-head"><h2>BADGES</h2><span>ECHTE AUSZEICHNUNGEN</span></div>
            {!historyAvailable ? <p className="rp-hub-mininote" role="status">{!user ? 'Melde dich für deine Medaillen an.' : history.loading ? 'Laufdaten werden geladen …' : 'Medaillen derzeit nicht verfügbar.'}</p> : <>
              <div className="rp-hub-medals">
                {runnerMedals(history.statisticsRaces, history.statisticsGhostSessions, history.now.getTime()).map(medal =>
                  <div className={'rp-hub-medal' + (medal.earned ? ' is-earned' : '')} key={medal.id}>
                    <Trophy aria-hidden="true" /><div><strong>{medal.name}</strong><small>{medal.description} · {medal.earned ? 'ERREICHT' : 'GESPERRT'}</small></div>
                  </div>)}
              </div>
              <p className="rp-hub-mininote">Private Beta-Medaillen aus den letzten geladenen Läufen (bis zu 150 je Typ). Keine verifizierte Wettkampfwertung; bei gelöschten oder älteren Läufen können sie entfallen.</p>
            </>}
          </>}
          {!user && activeSection !== 'identity' && activeSection !== 'style' && <Link className="rp-login-inline rp-hub-login" to="/login?next=%2Fprofile">ANMELDEN, UM DEIN PROFIL ZU SPEICHERN</Link>}
        </section>
      </div>
      {notice && <div className="rp-notice" role="status">{notice}</div>}
      <Nav userId={user?.id} account />

      <dialog ref={dialogRef} className="rp-modal-backdrop" aria-modal="true" aria-labelledby="rp-modal-title"
        onKeyDown={event => {
          if (event.key !== 'Tab' || event.defaultPrevented) return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'a[href],button,input,textarea,select,summary,[tabindex]'
          )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.target === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }}
        onCancel={event => { event.preventDefault(); changePane(null); }}
        onMouseDown={(event) => { if (event.target === event.currentTarget) changePane(null); }}>
        {pane && <section className="rp-modal">
          <div className="rp-modal-heading"><h2 id="rp-modal-title">{labelForPane[pane]}</h2>
            <button ref={closeRef} type="button" className="rp-modal-secondary" aria-label="Dialog schließen" onClick={() => changePane(null)}>✕</button>
          </div>
          <div className="rp-modal-scroll" key={pane} tabIndex={-1}>
          {pane === 'account' && user &&
            <button type="button" className="rp-modal-save rp-account-privacy" onClick={() => open('privacy')}>
              <ShieldCheck size={17} /> RANGLISTEN-DATENSCHUTZ
            </button>}
          {pane === 'account' && <details className="rp-account-audio">
            <summary><Headphones aria-hidden="true" size={20} />Musik &amp; Rennsignale<ChevronDown aria-hidden="true" size={20} /></summary>
            <AudioSettings />
          </details>}
          {pane === 'account' && (user ?
            <AccountDetailsPanel user={user} updateDisplayName={updateDisplayName}
              changePassword={changePassword} signOut={signOut} /> :
            <Link to="/login?next=%2Fprofile" className="rp-modal-save">ANMELDEN / REGISTRIEREN</Link>)}
          {pane === 'account' && <IosBuildInfo />}
          {pane === 'privacy' && <div className="rp-modal-form">
            <p className="rp-mini-note">Körperdaten, Profil-Bio und persönliche Einstellungen bleiben in deinem Konto. Nur freigegebene Ranglistenleistungen können öffentlich angezeigt werden.</p>
            {user ? <label className="rp-privacy-switch">
              <span>Ergebnisse in Ranglisten veröffentlichen{consentSaving ? ' · Speichert …' : optedIn === null ? (consentLoading ? ' · Lädt …' : ' · Nicht bestätigt') : ''}</span>
              <input type="checkbox" checked={optedIn === true} disabled={consentLoading || consentSaving || optedIn === null}
                ref={input=>{if(input)input.indeterminate=input.disabled;}}
                onChange={(event) => { void saveConsent(event.currentTarget.checked); }} />
            </label> : <Link to="/login?next=%2Fprofile" className="rp-modal-save">ZUM LOGIN</Link>}
            {consentError && <p role="alert" className="rp-modal-error">{consentError}</p>}
            {user && consentError && <button type="button" className="rp-modal-save" disabled={consentLoading || consentSaving} onClick={refreshConsent}>ERNEUT LADEN</button>}
            <LegalLinks />
          </div>}
          {pane === 'badges' && <div className="rp-modal-form">
            <Trophy size={34} color="#88dbe5" /><p>Noch keine vergebenen Badges. Hier erscheinen nur wirklich freigeschaltete Auszeichnungen.</p>
          </div>}
          {pane !== 'account' && pane !== 'privacy' && pane !== 'badges' && (user ?
            <form className="rp-modal-form" onSubmit={(event) => { void submitProfile(event); }}>
              {(profileLoading || profileReadError) && <p role="status" className="rp-modal-error">{profileLoading ? 'Profildaten werden geladen …' : 'Profil konnte nicht geladen werden. Bitte öffne die Profilseite erneut.'}</p>}
              {pane === 'editor' && <>
                <p className="rp-mini-note">Wähle dein RUNNIT-Profilbild. Die Auswahl wird mit deinem Konto synchronisiert.</p>
                <div className="rp-avatar-grid">
                  {AVATARS.map(item => (
                    <button type="button" key={item} aria-pressed={draft.avatar === item} disabled={saving}
                      onClick={() => editDraft({ ...draft, avatar: item })}>
                      <img src={avatarImages[item]} alt="" />{avatarNames[item]}
                    </button>
                  ))}
                </div>
              </>}
              {pane === 'dna' && <>
                <label>Geburtsjahr
                  <input type="number" inputMode="numeric" min="1900" max={new Date().getFullYear()}
                    value={draft.birthYear} disabled={saving} onChange={event => editDraft({ ...draft, birthYear: event.currentTarget.value })} placeholder="Optional" />
                </label>
                <label>Geschlecht (freiwillig)
                  <select value={draft.gender} disabled={saving} onChange={event => editDraft({ ...draft, gender: event.currentTarget.value })}>
                    <option value="">Keine Angabe</option><option>Männlich</option><option>Weiblich</option><option>Divers</option>
                  </select>
                </label>
                <label>Körpergröße (cm)
                  <input inputMode="decimal" type="number" min="80" max="250" step="0.1" placeholder="z. B. 173"
                    value={draft.heightCm} disabled={saving} onChange={event => editDraft({ ...draft, heightCm: event.currentTarget.value })} />
                </label>
                <label>Gewicht (kg)
                  <input inputMode="decimal" type="number" min="20" max="300" step=".1" placeholder="z. B. 80"
                    value={draft.weightKg} disabled={saving} onChange={event => editDraft({ ...draft, weightKg: event.currentTarget.value })} />
                </label>
                <p className="rp-mini-note">BMI: {bmiFor(draft) === null ? '—' : bmiFor(draft)!.toFixed(1).replace('.', ',')} · aus deinen Eingaben berechnet, keine Körperanalyse. Der Körperscan ist eine Animation und keine echte Messung.</p>
              </>}
              {pane === 'equipment' && <label>Dein Laufschuh-Typ
                <select value={draft.shoeType} disabled={saving} onChange={event => editDraft({ ...draft, shoeType: event.currentTarget.value })}>
                  <option value="">Keine Angabe</option><option value="Straße">Straße</option>
                  <option value="Trail">Trail</option><option value="Allround">Allround</option>
                  <option value="Spikes">Spikes</option>
                </select>
              </label>}
              {pane === 'training' && <>
                <label>Bevorzugter Laufstil
                  <select value={draft.runningStyle} disabled={saving} onChange={event => editDraft({ ...draft, runningStyle: event.currentTarget.value })}>
                    <option value="">Keine Angabe</option><option value="Sprint">Sprint</option>
                    <option value="Mittelstrecke">Mittelstrecke</option>
                    <option value="Langstrecke">Langstrecke</option>
                    <option value="Allround">Allround</option>
                  </select>
                </label>
                <p className="rp-mini-note">Kalibrierte Gehschrittlänge: {user.walkingCalibration ?
                  (user.walkingCalibration.walkingStrideM * 100).toFixed(1).replace('.', ',') + ' cm' :
                  'noch keine Messung'} · experimentell, keine Wettkampfwertung.</p>
                <Link to="/calibration" className="rp-modal-secondary">SCHRITTLÄNGE KALIBRIEREN</Link>
                <p className="rp-mini-note">ENTWICKLUNGSLABORE · nur Diagnostik und Simulation, keine Wettkampfergebnisse</p>
                <Link to="/gps-lab" className="rp-modal-secondary">SCHRITTZÄHLER TEST</Link>
                <Link to="/fusion-lab" className="rp-modal-secondary">GPS × IMU FUSION · DEMO</Link>
                <Link to="/sprint-lab" className="rp-modal-secondary">SPRINT-SIMULATION · DEMO</Link>
              </>}
              {pane === 'goals' && <>
                <label>Dein persönliches Ziel
                  <input type="text" maxLength={100} value={draft.focus} disabled={saving} placeholder="z. B. Technik verbessern"
                    onChange={event => editDraft({ ...draft, focus: event.currentTarget.value, focusDone: false })} />
                </label>
                <label className="rp-goal-check"><input type="checkbox" checked={draft.focusDone} disabled={saving}
                  onChange={event => editDraft({ ...draft, focusDone: event.currentTarget.checked })} /> Ziel erreicht</label>
              </>}
              {pane === 'bio' && <label>Deine Runner-Bio (max. 180 Zeichen)
                <textarea maxLength={180} value={draft.bio} disabled={saving} onChange={event => editDraft({ ...draft, bio: event.currentTarget.value })} placeholder="Wer bist du? Was motiviert dich?" />
              </label>}
              {error && <p role="alert" className="rp-modal-error">{error}</p>}
              <button className="rp-modal-save" type="submit" disabled={saving || profileLoading || profileReadError}>{saving ? 'SPEICHERT …' : 'IN SUPABASE SPEICHERN'}</button>
              <button className="rp-modal-secondary" type="button" disabled={saving} onClick={() => changePane('privacy')}><ShieldCheck size={15}/> PRIVATSPHÄRE</button>
            </form> : <div className="rp-modal-form"><p>Als Gast kannst du das Profil ansehen. Zum Speichern melde dich an.</p>
              <Link to="/login?next=%2Fprofile" className="rp-modal-save">ANMELDEN / REGISTRIEREN</Link>
            </div>)}
          </div>
        </section>}
      </dialog>
    </main>
  );
}

// Both entry points use the same verified consent, without loading history
// or profile drafts on a direct visit from the leaderboard.
function useRankingConsent({user, beginAccountMutation}:UseSupabaseUserReturn, pane:Pane) {
  const [optedIn, setOptedIn] = useState<boolean | null>(null);
  const [consentLoading, setConsentLoading] = useState(Boolean(user?.id));
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [consentRevision, setConsentRevision] = useState(0);
  const consentRequests = useRef(createStatsGoalRequests());
  // Consent has its own read/write lifetime; recovery never reloads profile drafts.
  useLayoutEffect(() => {
    const gate = consentRequests.current;
    gate.open();
    setOptedIn(null); setConsentLoading(Boolean(user?.id)); setConsentSaving(false); setConsentError('');
    const signal = user?.sessionSignal;
    const retire = () => {
      gate.close();
      setOptedIn(null); setConsentLoading(false); setConsentSaving(false);
      setConsentError('Sitzung beendet. Bitte melde dich erneut an.');
    };
    if (signal?.aborted) retire();
    else signal?.addEventListener('abort', retire, {once:true});
    return () => { signal?.removeEventListener('abort', retire); gate.close(); };
  }, [user?.id, user?.sessionSignal]);
  const refreshConsent = useCallback(() => {
    if (consentRequests.current.canRefresh()) setConsentRevision(n => n + 1);
  }, []);
  // Both entry points read on opening. Retire a previous answer before paint,
  // but leave an outstanding save in control of its own confirmation.
  useLayoutEffect(() => {
    if (!user?.id || pane !== 'privacy') return;
    const read = consentRequests.current.beginRead();
    if (!read) return;
    const controller = new AbortController();
    setOptedIn(null); setConsentLoading(true); setConsentError('');
    void (async () => {
      const pending = pendingConsentWrite(user.sessionSignal);
      if (pending) {
        await pending;
        if (!read.current() || controller.signal.aborted || user.sessionSignal?.aborted) return;
      }
      const consent = await withRequestDeadline(signal => supabase.from('users').select('id,leaderboard_opt_in').eq('id', user.id).abortSignal(signal).maybeSingle(), 15000, controller.signal);
      if (!read.current()) return;
      if (consent.error || consent.data?.id !== user.id || typeof consent.data?.leaderboard_opt_in !== 'boolean') {
        setConsentError('Datenschutz-Einstellung konnte nicht bestätigt werden. Bitte erneut laden.');
      } else { setConsentError(''); setOptedIn(consent.data.leaderboard_opt_in); }
    })().catch(() => {
      if (read.current()) setConsentError('Datenschutz-Einstellung konnte nicht geladen werden.');
    }).finally(() => {
      if (read.current()) { read.finish(); setConsentLoading(false); }
    });
    return () => { read.finish(); controller.abort(); };
  }, [user?.id, user?.sessionSignal, pane, consentRevision]);
  useEffect(() => {
    if (!user?.id || pane !== 'privacy') return;
    return subscribeVisibleRefresh(refreshConsent, window, document);
  }, [user?.id, pane, refreshConsent]);

  async function saveConsent(next: boolean) {
    if (!user?.id || consentSaving || consentLoading || optedIn === null) return;
    const write = consentRequests.current.beginSave();
    if (!write) return;
    setConsentSaving(true); setConsentError('');
    try {
      const assertCurrent = beginAccountMutation();
      const { data, error: updateError } = await withConsentWrite(user.sessionSignal, () => withRequestDeadline(async signal => {
        const update = await accountRow(supabase, user.id, user.sessionSignal, signal);
        assertCurrent();
        if (!write.current()) throw new Error('Consent form closed');
        return update({ leaderboard_opt_in: next }).select('id,leaderboard_opt_in').abortSignal(signal).single();
      }, 15000, user.sessionSignal));
      if (!write.current()) return;
      assertCurrent();
      if (updateError || data?.id !== user.id || data?.leaderboard_opt_in !== next) throw updateError || new Error('not confirmed');
      setOptedIn(next);
    } catch {
      if (write.current()) {
        setOptedIn(null);
        setConsentError('Speichern konnte nicht bestätigt werden. Bitte lade die Einstellung erneut.');
      }
    } finally { if (write.current()) { write.finish(); setConsentSaving(false); } }
  }
  return { optedIn, consentLoading, consentSaving, consentError, refreshConsent, saveConsent };
}

function RankingPrivacy({auth,back}:{auth:UseSupabaseUserReturn;back:ReturnType<typeof privacyReturn>}) {
  const { optedIn, consentLoading, consentSaving, consentError, refreshConsent, saveConsent } = useRankingConsent(auth, 'privacy');
  const [podiumBusy,setPodiumBusy]=useState(false);
  const pending = consentLoading || consentSaving || optedIn === null;
  const StatusIcon = consentError ? ShieldAlert : pending ? Shield : ShieldCheck;
  return <Screen title="Freigaben" scene="standings" className="ranking-privacy" back={back.href}
    caption={<span>Alle Distanzen</span>}>
    <div className="soc-results" role="region" aria-label="Ranglistenfreigabe" tabIndex={0}>
      <section className="aero-glass ranking-consent" aria-labelledby="ranking-consent-title"
        data-state={consentError ? 'uncertain' : pending ? 'pending' : 'confirmed'}>
        <h2 className="aero-title" id="ranking-consent-title"><StatusIcon aria-hidden size={24}/>Deine 1v1-Ergebnisse</h2>
        <p>Mit deiner Freigabe können andere deinen Runner-Namen und deine Leistungen in öffentlichen Ranglisten sehen.</p>
        <label>Ergebnisse veröffentlichen
          <input type="checkbox" checked={optedIn === true} disabled={pending || podiumBusy}
            aria-describedby="ranking-consent-state" ref={input=>{if(input)input.indeterminate=pending;}}
            onChange={event=>{ void saveConsent(event.currentTarget.checked); }}/>
        </label>
        <strong role="status" id="ranking-consent-state">{consentSaving ? 'Wird gespeichert …' : consentLoading ? 'Wird geprüft …' :
          optedIn === null ? 'Freigabe nicht bestätigt' : optedIn ? 'Veröffentlichung erlaubt' : 'Privat'}</strong>
        {consentError && <><p role="alert">{consentError}</p>
          <button type="button" className="aero-button" disabled={consentLoading || consentSaving}
            onClick={refreshConsent}>Erneut laden</button></>}
        <p>Solo- und Ghost-Zeiten bleiben privat. Du kannst deine Freigabe hier jederzeit zurücknehmen.</p>
        {podiumEnabled && optedIn===true && !pending && !consentError && auth.user?.sessionSignal && !auth.user.sessionSignal.aborted &&
          <PodiumConsent userId={auth.user.id} session={auth.user.sessionSignal} beginAccountMutation={auth.beginAccountMutation}
            setBusy={setPodiumBusy} reload={refreshConsent}/>}
        <Link className="aero-cta" to={back.href}>{back.label}</Link>
        <LegalLinks/>
      </section>
    </div>
  </Screen>;
}
