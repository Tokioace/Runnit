import { resetPageScrollToTop } from '../../lib/pageScroll';
import { pastedEmailCode } from '../../lib/pastedEmailCode';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft,
  Mail, ShieldCheck,
} from 'lucide-react';
import type { UseSupabaseUserReturn } from '../../hooks/useSupabaseUser';
import IosBuildInfo from '../ui/IosBuildInfo';
import LegalLinks from '../legal/LegalLinks';
import { isNativeAuthRuntime, type SocialProvider } from '../../lib/authRedirect';
import AccountAuthPanel from '../profile/AccountAuthPanel';
import { Link } from 'react-router-dom';
import { forgetWebRegistration } from '../../lib/pendingRegistration';
import { clearSprintCode, rememberSprintCode, sprintCodeStorage } from '../../lib/sprintCodeReturn';
import { sprintLoginChoice } from '../../lib/sprintDistance';
import '../../styles/accountLogin.css';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';

type Props = Pick<UseSupabaseUserReturn,
  'signInWithProvider' | 'sendMagicLink' | 'verifyEmailOtp' | 'signIn' | 'signUp' | 'resendSignupConfirmation' | 'loadError' | 'retrySession'
> & { onContinueAsGuest: () => void; returnPath?: string; sprintCodeAt?: number; initialMode?: 'signin' | 'signup' };

type EmailMode = 'resume-code' | 'confirm-signup' | 'hidden' | 'magic-link' | 'password';

const providers: { id: SocialProvider; title: string; marker: string; style: string }[] = [
  { id: 'apple', title: 'Mit Apple fortfahren', marker: '', style: 'border-white/15 bg-white text-slate-950 hover:bg-white/90' },
  { id: 'google', title: 'Mit Google fortfahren', marker: 'G', style: 'border-white/15 bg-[#182033] text-white hover:bg-[#222e49]' },
  { id: 'facebook', title: 'Mit Facebook fortfahren', marker: 'f', style: 'border-blue-500/25 bg-[#15254b] text-white hover:bg-[#20376c]' },
];

function authErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message.toLowerCase() : '';
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code).toLowerCase() : '';
  if (code === 'email_address_not_authorized' || detail.includes('email address not authorized')) {
    return 'Supabase darf an diese E-Mail-Adresse noch nicht senden. Für normale Runnit-Konten muss ein eigener SMTP-Mailserver eingerichtet werden.';
  }
  if (code === 'over_email_send_rate_limit' || detail.includes('email rate limit') || detail.includes('for security purposes, you can only request this after')) {
    return 'Supabase blockiert derzeit weitere E-Mails wegen eines Versandlimits oder einer kurzen Wartefrist. Bitte fordere nicht wiederholt einen Code an und versuche es später erneut.';
  }
  if (detail.includes('provider') || detail.includes('unsupported') || detail.includes('disabled')) {
    return 'Dieser Anmeldeanbieter ist im Runnit-Backend noch nicht aktiviert.';
  }
  if (detail.includes('expired') || detail.includes('invalid token') || detail.includes('otp')) {
    return 'Dieser Code ist ungültig oder abgelaufen. Bitte fordere einen neuen Code an.';
  }
  if (detail.includes('over_email_send_rate_limit') || (detail.includes('email') && detail.includes('rate limit'))) {
    return 'Der E-Mail-Versand ist vorübergehend begrenzt. Warte mit einem neuen Link; du kannst Runnit solange als Gast erkunden.';
  }
  if (detail.includes('rate limit') || detail.includes('too many')) {
    return 'Zu viele Anmeldeversuche. Bitte warte etwas und versuche es dann erneut.';
  }
  if (detail.includes('network') || detail.includes('fetch')) {
    return 'Keine Verbindung zum Anmeldedienst. Prüfe bitte dein Internet.';
  }
  if (detail.includes('redirect') || detail.includes('url not allowed')) {
    return 'Die Rückkehradresse ist noch nicht für die Anmeldung freigegeben.';
  }
  return 'Anmeldung konnte nicht gestartet werden. Bitte versuche es erneut oder nutze E-Mail.';
}

export default function WelcomeAuthScreen({ signInWithProvider, sendMagicLink, verifyEmailOtp, signIn, signUp, resendSignupConfirmation, loadError, retrySession, onContinueAsGuest, returnPath, sprintCodeAt, initialMode = 'signin' }: Props) {
  const nativeAuth = isNativeAuthRuntime();
  const sprint = sprintLoginChoice(returnPath);
  const [restoredAt] = useState(() => nativeAuth && sprint ? sprintCodeAt : undefined);
  const [emailMode, setEmailMode] = useState<EmailMode>(restoredAt ? 'resume-code' : 'password');
  const resuming = emailMode === 'resume-code';
  const confirming = emailMode === 'confirm-signup' || (resuming && initialMode === 'signup');
  const resumedLogin = resuming && !confirming && !!restoredAt;
  const resumeAddress = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  // Keep the last successful recipient in this mounted form only. Editing
  // clears the digits immediately. Switching back must not require a resend.
  const [requestedEmail, setRequestedEmail] = useState<string | null>(null);
  const verificationEmail = resuming
    ? email.trim() || null
    : requestedEmail === email.trim() ? requestedEmail : null;
  const enteringCode = nativeAuth && (resuming || confirming || (emailMode === 'magic-link' && !!verificationEmail));
  const codeTitle = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    // A tap near the bottom of the password form can leave the new step off screen.
    // Keep the keyboard and editing position if the recipient was just corrected.
    if (!enteringCode || document.activeElement?.id === 'welcome-email') return;
    codeTitle.current?.focus({ preventScroll: true });
    resetPageScrollToTop(window, document);
  }, [enteringCode]);

  const [otpCode, setOtpCode] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const resendAt = useRef(restoredAt ? restoredAt + 60_000 : 0);
  const [emailResendCooldown, setRemainingSeconds] = useState(() =>
    Math.max(0, Math.ceil((resendAt.current - Date.now()) / 1000)));
  const startEmailCooldown = () => {
    const now = Date.now();
    resendAt.current = now + 60_000;
    setRemainingSeconds(60);
    if (nativeAuth && sprint && returnPath) {
      const { pathname, search, hash } = window.location;
      const account = initialMode === 'signin' ? '/login' : '/register';
      if (pathname === account && search === '?next=' + encodeURIComponent(returnPath) && !hash) {
        rememberSprintCode(sprintCodeStorage(), initialMode, returnPath, now);
      }
    }
  };
  useLayoutEffect(() => {
    if (nativeAuth && (emailMode === 'password' ||
        (emailMode === 'magic-link' && requestedEmail && !verificationEmail))) {
      clearSprintCode(sprintCodeStorage());
    }
  }, [emailMode, nativeAuth, requestedEmail, verificationEmail]);
  const lifetime = useRef(createMeasurementLifetime());
  const submitting = useRef(false);
  useLayoutEffect(() => {
    lifetime.current.open();
    submitting.current = false;
    return () => lifetime.current.close();
  }, []);

  useEffect(() => {
    if (emailResendCooldown <= 0) return;
    // iOS may suspend timers while the runner checks Mail.
    const update = () => {
      const remaining = Math.ceil((resendAt.current - Date.now()) / 1000);
      setRemainingSeconds(seconds => Math.max(0, Math.min(seconds, remaining)));
    };
    const interval = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.clearInterval(interval);
    };
  }, [emailResendCooldown > 0]);

  // Signup already requested the confirmation email. Keep its recipient
  // in this screen only, without dispatching a separate login request.
  const confirmSignup = (address: string) => {
    setEmail(address);
    setRequestedEmail(address);
    startEmailCooldown();
    switchEmailMode('confirm-signup');
  };

  const changeForm = (
    <Link to={{pathname:initialMode === 'signin' ? '/register' : '/login',
      search:returnPath && returnPath!=='/home' ? '?next='+encodeURIComponent(returnPath) : ''}}
      onClick={initialMode === 'signup' ? forgetWebRegistration : undefined}
      replace={!!sprint} className="st-switch">
      {confirming ? 'Mit Passwort anmelden' : initialMode === 'signin' ? 'Jetzt registrieren' : 'Jetzt anmelden'}
    </Link>
  );

  // All non-password auth actions share one synchronous dispatch gate.
  // An SDK request already dispatched may still emit an authoritative Auth
  // event, but its retired form must not publish stale feedback.
  const runAuthRequest = async (kind: string, action: (isLive: () => boolean) => Promise<void>) => {
    if (!lifetime.current.isActive() || submitting.current) return;
    const isLive = lifetime.current.capture();
    submitting.current = true;
    setPending(kind);
    setError(null);
    setNotice(null);
    try {
      await action(isLive);
    } catch (e) {
      if (isLive()) setError(authErrorMessage(e));
    } finally {
      if (isLive()) {
        submitting.current = false;
        setPending(null);
      }
    }
  };

  const startProvider = async (provider: SocialProvider) => {
    await runAuthRequest(provider, async () => {
      await signInWithProvider(provider);
      // Supabase will redirect to the provider; a completed session unlocks the app.
    });
  };

  const submitEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (emailResendCooldown > 0) return;
    await runAuthRequest('email', async isLive => {
      await sendMagicLink(email);
      if (!isLive()) return;
      startEmailCooldown();
      setRequestedEmail(email.trim());
      setOtpCode('');
      setNotice(nativeAuth ? 'E-Mail angefordert. Prüfe auch deinen Spamordner.' : 'Falls die E-Mail zugestellt wird, enthält sie deinen Anmeldelink. Wenn zusätzlich ein sechsstelliger Code enthalten ist, kannst du ihn direkt hier eingeben. Prüfe auch den Spamordner.');
    });
  };

  const resendConfirmation = async () => {
    if (!nativeAuth || !confirming || !verificationEmail || emailResendCooldown > 0) return;
    if (resuming && !resumeAddress.current?.reportValidity()) return;
    await runAuthRequest('resend', async isLive => {
      await resendSignupConfirmation(verificationEmail);
      if (!isLive()) return;
      startEmailCooldown();
      setOtpCode('');
      setNotice('Falls die Bestätigung noch aussteht, erhältst du eine neue E-Mail. Verwende den neuesten Code.');
    });
  };

  const submitOtpCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!verificationEmail) return;
    await runAuthRequest('otp', async () => {
      await verifyEmailOtp(verificationEmail, otpCode);
      // Supabase emits SIGNED_IN; the global session gate opens the app.
    });
  };

  const switchEmailMode = (next: EmailMode) => {
    if (!lifetime.current.isActive() || submitting.current) return;
    setOtpCode('');
    setEmailMode(next);
    setError(null);
    setNotice(null);
  };
  const openEmail = () => switchEmailMode('magic-link');

  return (
    <main className="runnit-native-auth-safe aero-page st-login account-login" data-code-entry={enteringCode || undefined}>
      <div className="aero-wrap">
        {resuming && restoredAt ? (
          <button type="button" onClick={onContinueAsGuest} disabled={Boolean(pending)}
            className="aero-glass st-back" aria-label="Als Gast zu Home">
            <ArrowLeft size={18} aria-hidden/> Als Gast
          </button>
        ) : (
          <Link to={sprint?.home ?? '/'} replace={!!sprint} onClick={forgetWebRegistration} className="aero-glass st-back">
            <ArrowLeft size={18} aria-hidden/> Home
          </Link>
        )}
        <img className="st-brand" src="/street/wordmark.svg" alt="RUNNIT"/>
        <section aria-label={initialMode === 'signup' ? 'Konto registrieren' : 'Bei RUNNIT anmelden'} className="aero-glass st-box">
          <small className={sprint ? 'auth-sprint-flag' : undefined}>
            {sprint ? `${sprint.mode === 'solo' ? 'Solo' : 'Ghost'} · ${sprint.distance} m` : 'RUNNIT · STREET RIVALS'}
          </small>
          <h1 id="account-page-title" className="aero-title" ref={codeTitle} tabIndex={enteringCode ? -1 : undefined}>
            {enteringCode ? (confirming ? 'E-Mail bestätigen' : restoredAt && resuming ? 'Weiter mit Code' : 'E-Mail-Code') : initialMode === 'signup' ? 'REGISTRIEREN.' : 'ANMELDEN.'}
          </h1>
          {emailMode === 'password' ? (
            <AccountAuthPanel signIn={signIn} signUp={signUp} initialMode={initialMode} hideModeSwitch
              retrySession={loadError && initialMode === 'signin' && !pending ? retrySession : undefined}
              onConfirmation={nativeAuth && initialMode === 'signup' ? confirmSignup : undefined} />
          ) : emailMode === 'hidden' ? (
            <div className="auth-options">
              <h2 className="text-lg font-extrabold">Mit einem Anbieter fortfahren</h2>
              <p className="text-xs leading-5 text-white/60">Die Anbieter müssen im RUNNIT-Backend freigeschaltet sein.</p>
              {providers.map(({ id, title, marker, style }) => (
                <button key={id} type="button" disabled={Boolean(pending)} onClick={() => { void startProvider(id); }}
                  className={`flex min-h-14 w-full items-center gap-4 rounded-2xl border px-4 py-3 text-left text-sm font-bold transition-colors disabled:opacity-55 ${style}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xl font-black ${id === 'apple' ? 'text-slate-950' : id === 'facebook' ? 'text-blue-400' : 'text-white'}`} aria-hidden="true">{marker}</span>
                  <span className="flex-1">{pending === id ? 'Weiterleitung …' : title}</span>
                  <ArrowRight className="h-4 w-4 opacity-55" aria-hidden="true" />
                </button>
              ))}
              <button type="button" disabled={Boolean(pending)} onClick={() => switchEmailMode('password')}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 text-sm font-bold text-cyan-100">
                <Mail className="h-5 w-5" aria-hidden="true" /> Mit E-Mail fortfahren
              </button>
              {initialMode === 'signin' && (
                <button type="button" disabled={Boolean(pending)} onClick={openEmail} className="min-h-11 w-full text-center text-xs font-bold text-cyan-200">
                  Anmeldelink oder E-Mail-Code nutzen
                </button>
              )}
            </div>
          ) : (
            <section aria-label={confirming ? 'E-Mail bestätigen' : 'Anmeldelink und E-Mail-Code'} className="auth-options">
              {confirming && !resuming && (
                <p role="status">Falls die Registrierung möglich ist, erhältst du eine E-Mail. Gib den Code hier ein.</p>
              )}
              {!resuming && !confirming && (
                <>
                  {!enteringCode && (
                    <>
                      <button type="button" disabled={Boolean(pending)} onClick={() => switchEmailMode('password')}
                        className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-cyan-200 hover:text-white">
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Zur Anmeldung mit Passwort
                      </button>
                      <h2 className="text-lg font-extrabold">Ohne Passwort anmelden</h2>
                      <p className="text-xs leading-5 text-white/60">{nativeAuth ? 'Nutze die Adresse deines bestehenden Kontos. Nach der Anmeldung kannst du unter Profil → Konto → Passwort ändern ein neues Passwort setzen.' : 'Nutze deinen Anmeldelink oder den sechsstelligen Code aus der E-Mail. Mit einer neuen Adresse kann ein Konto entstehen.'}</p>
                    </>
                  )}
                  {/* Keep the field mounted while editing. With a pending code,
                      Return belongs to verification, never to a resend. */}
                  <form id="welcome-request" onSubmit={event => { void submitEmail(event); }} className="auth-form">
                    <label htmlFor="welcome-email" className="block text-xs font-bold text-white/75">E-Mail-Adresse</label>
                    <input id="welcome-email" type="email" autoCapitalize="none" spellCheck={false}
                      form={enteringCode ? 'welcome-code' : undefined} required autoComplete="email" inputMode="email"
                      disabled={Boolean(pending)} value={email} onChange={e => { setEmail(e.target.value); setOtpCode(''); setError(null); setNotice(null); }}
                      placeholder="name@beispiel.de"
                      className="min-h-14 w-full rounded-2xl border border-white/20 bg-[#0d1322] px-4 text-sm text-white outline-none placeholder:text-white/30 focus:ring-2 focus:ring-cyan-300/50" />
                    {!enteringCode && (
                      <button type="submit" disabled={Boolean(pending) || emailResendCooldown > 0} className="aero-cta">
                        {pending === 'email' ? 'E-Mail wird angefordert …' : emailResendCooldown > 0 ? `Erneut senden in ${emailResendCooldown} s` : verificationEmail ? 'Neuen Link oder Code senden' : nativeAuth ? 'E-Mail-Code senden' : 'Anmeldelink senden'}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </form>
                </>
              )}
              {(resuming || verificationEmail) && (
                <form id="welcome-code" onSubmit={event => { void submitOtpCode(event); }} className="auth-form">
                  {resuming && (
                    <>
                      <label htmlFor="resume-email" className="text-xs font-bold">
                        {restoredAt ? 'E-Mail-Adresse zum Code' : 'E-Mail-Adresse'}
                      </label>
                      <input id="resume-email" ref={resumeAddress} type="email" inputMode="email" autoComplete="email"
                        autoCapitalize="none" spellCheck={false} required disabled={Boolean(pending)}
                        placeholder="name@beispiel.de" value={email}
                        onChange={event => {
                          setEmail(event.target.value);
                          setOtpCode('');
                          setError(null);
                          setNotice(null);
                        }}
                        className="min-h-12 rounded-2xl border border-white/20 bg-[#0d1322] px-4 text-base text-white"/>
                    </>
                  )}
                  {!nativeAuth && <p className="flex items-center gap-2 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> E-Mail angefordert
                  </p>}
                  <label htmlFor="welcome-otp" className="block text-xs font-semibold text-white/75">{nativeAuth ? 'Sechsstelliger E-Mail-Code' : 'Sechsstelliger E-Mail-Code (falls vorhanden)'}</label>
                  <input id="welcome-otp" name="one-time-code" type="text" inputMode="numeric"
                    autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
                    value={otpCode} disabled={Boolean(pending)}
                    onPaste={event => {
                      event.preventDefault();
                      if (pending || submitting.current) return;
                      const field = event.currentTarget;
                      const next = pastedEmailCode(event.clipboardData.getData('text/plain'), field.value, field.selectionStart, field.selectionEnd);
                      setOtpCode(next ?? '');
                      setError(next === null ? 'Füge nur den sechsstelligen Code aus der E-Mail ein.' : null);
                    }}
                    onChange={event => {
                      setError(null);
                      setOtpCode(event.target.value.replace(/[^0-9]/g, ''));
                    }}
                    placeholder={nativeAuth ? '– – – – – –' : '123456'}
                    className="min-h-14 w-full rounded-2xl border border-emerald-300/20 bg-[#0d1322] px-4 text-center text-lg font-black tracking-[0.2em] text-white outline-none placeholder:text-white/20 focus:ring-2 focus:ring-emerald-300/50" />
                  <button type="submit" disabled={Boolean(pending) || !verificationEmail || otpCode.length !== 6}
                    className="aero-cta">
                    {pending === 'otp' ? 'Code wird geprüft …' : confirming ? 'Bestätigen und anmelden' : 'Mit Code anmelden'}
                  </button>
                  {enteringCode && error && <p role="alert">{error}</p>}
                  {enteringCode && notice && <p role="status">{notice}</p>}
                  {enteringCode && !confirming && !resuming && (
                    <button type="submit" form="welcome-request" className="auth-code-secondary"
                      disabled={Boolean(pending) || emailResendCooldown > 0}>
                      {pending === 'email' ? 'E-Mail wird angefordert …' : emailResendCooldown > 0 ? `Erneut senden in ${emailResendCooldown} s` : 'Neuen Code senden'}
                    </button>
                  )}
                  {confirming ? (
                    <div className="auth-link-return">
                      <p>Nur ein Link? Öffne ihn und kehre zu RUNNIT zurück.</p>
                      {changeForm}
                    </div>
                  ) : resumedLogin ? (
                    <p className="auth-code-hint">Nur ein Link? Melde dich hier mit Passwort an.</p>
                  ) : (
                    <p className="text-[11px] leading-5 text-white/55">{nativeAuth
                      ? 'Nur ein Link in der E-Mail? Damit meldest du dich im Browser an. Für die App brauchst du den Code oder dein Passwort.'
                      : 'Kein Code in der E-Mail? Öffne den Link in diesem Browser. Dein Passwort änderst du danach unter Profil → Konto → Passwort ändern.'}</p>
                  )}
                  {confirming && (
                    <button type="button" className="auth-code-secondary min-h-11 text-sm font-bold text-cyan-200 disabled:opacity-60"
                      disabled={Boolean(pending) || emailResendCooldown > 0 || !verificationEmail}
                      onClick={() => { void resendConfirmation(); }}>
                      {pending === 'resend' ? 'E-Mail wird angefordert …' : emailResendCooldown > 0
                        ? `Erneut senden in ${emailResendCooldown} s` : 'Bestätigung erneut senden'}
                    </button>
                  )}
                  {enteringCode && (
                    <button type="button" className="auth-code-secondary auth-code-password min-h-11 text-sm font-bold text-cyan-200" disabled={Boolean(pending)}
                      onClick={() => {
                        if (submitting.current) return;
                        if (confirming || resuming) {
                          setEmail('');
                          setRequestedEmail(null);
                        }
                        switchEmailMode('password');
                      }}>
                      {confirming ? 'Erneut registrieren' : resumedLogin ? 'Mit Passwort anmelden' : 'Zur Anmeldung mit Passwort'}
                    </button>
                  )}
                  {resuming && !confirming && (
                    <button type="button" className="auth-code-secondary min-h-11 text-sm font-bold text-cyan-200"
                      disabled={Boolean(pending) || emailResendCooldown > 0} onClick={openEmail}>
                      {emailResendCooldown > 0 ? `Neuer Code in ${emailResendCooldown} s` : 'Neuen Code anfordern'}
                    </button>
                  )}
                </form>
              )}
            </section>
          )}

          {loadError && (emailMode !== 'password' || initialMode !== 'signin') && <p role="status">Der bisherige Kontostatus konnte nicht geladen werden. Versuche deine Anmeldung erneut.</p>}
          {!enteringCode && error && <p role="alert">{error}</p>}
          {!enteringCode && notice && <p role="status">{notice}</p>}
          {!confirming && changeForm}
          {emailMode === 'password' && <div className="auth-alternatives">
            {initialMode === 'signin' && (
              <button type="button" disabled={Boolean(pending)} onClick={openEmail}>
                {nativeAuth ? 'Passwort vergessen? E-Mail-Code verwenden' : 'Lieber ohne Passwort? Anmeldelink oder Code verwenden'}
              </button>
            )}
            {!nativeAuth && <button type="button" disabled={Boolean(pending)} onClick={() => switchEmailMode('hidden')}>
              Weitere Anmeldearten (Apple, Google, Facebook)
            </button>}
            {nativeAuth && (
              <button type="button" disabled={Boolean(pending)} onClick={() => switchEmailMode('resume-code')}>
                Ich habe schon einen E-Mail-Code
              </button>
            )}
          </div>}
          {!(resuming && restoredAt) && (
            <button type="button" className="aero-button" onClick={onContinueAsGuest} disabled={Boolean(pending)}>
              {sprint ? 'Als Gast zu Home' : 'Als Gast fortfahren'}
            </button>
          )}
          <p>Für echte Rennen brauchst du ein Konto.</p>
        </section>
        <footer className="auth-footer">
          <details>
            <summary><ShieldCheck size={17} aria-hidden/> Hinweise zur Anmeldung</summary>
            <p>Du hast schon ein Konto? Melde dich mit deiner E-Mail-Adresse und deinem Passwort an. Du brauchst kein neues Konto.</p>
            <p>Deine Anmeldedaten werden an Supabase Auth gesendet.</p>
            {nativeAuth
              ? <p>Auf iOS kannst du dich mit Passwort oder E-Mail-Code anmelden.</p>
              : <p>Du bleibst normalerweise im selben Browser angemeldet. In-App-Browser, private Tabs und andere Vorschau-Adressen teilen gespeicherte Anmeldungen nicht. Apple, Google und Facebook brauchen eine gesonderte Freischaltung.</p>}
          </details>
          <LegalLinks />
          <IosBuildInfo />
        </footer>
      </div>
    </main>
  );
}
