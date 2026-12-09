import { useEffect, useRef, useState } from 'react';
import { OPEN_EVENT_LIFETIME_MS, openEventClockLabel, openEventMsLeft } from '../../lib/duelExpiry.ts';
import { startVisibleDisplayClock } from '../../lib/visibleDisplayClock';

type Props = {
  expiresAt: string;
  variant?: 'hud' | 'inline';
  onExpire?: () => void;
};

/** Isolated 1Hz island: the entire MapLibre/ArcadeMap view is NOT rerendered
 * every second, and the timer resumes from server time after iOS suspension. */
export default function OpenEventCountdown({ expiresAt, variant = 'inline', onExpire }: Props) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const latestExpiry = useRef(expiresAt);
  latestExpiry.current = expiresAt;
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const notifiedExpiry = useRef<string | null>(null);
  useEffect(() => {
    if (notifiedExpiry.current !== expiresAt) notifiedExpiry.current = null;
    return startVisibleDisplayClock(() => {
      if (latestExpiry.current !== expiresAt) return false;
      const now = Date.now();
      setNowMs(now);
      if (openEventMsLeft(expiresAt, now) > 0) return true;
      if (notifiedExpiry.current !== expiresAt) {
        notifiedExpiry.current = expiresAt;
        onExpireRef.current?.();
      }
      return false;
    }, 1000);
  }, [expiresAt]);

  const remainingMs = openEventMsLeft(expiresAt, nowMs);

  const label = openEventClockLabel(expiresAt, nowMs);
  const endingSoon = remainingMs > 0 && remainingMs <= 5 * 60_000;
  if (variant === 'inline') {
    return (
      <time dateTime={expiresAt} className={'runnit-open-countdown-inline' + (endingSoon ? ' is-urgent' : '')}
        role="timer" aria-live="off" title="Verbleibende Zeit, um diesem Rennen beizutreten">
        {remainingMs > 0 ? label : 'ABGELAUFEN'}
      </time>
    );
  }

  return (
    <div className={'runnit-open-countdown-hud' + (endingSoon ? ' is-urgent' : '')} aria-label="Zeit bis zum Ablauf deiner offenen Challenge">
      <div className="runnit-open-countdown-heading">
        <span className="runnit-open-countdown-led" aria-hidden="true" />
        <span>MEIN EVENT · ENDET IN</span>
        <time role="timer" aria-live="off" dateTime={expiresAt}>{remainingMs > 0 ? label : '00:00'}</time>
      </div>
      <div className="runnit-open-countdown-track" aria-hidden="true">
        <span style={{ width: Math.min(100, 100 * remainingMs / OPEN_EVENT_LIFETIME_MS) + '%' }} />
      </div>
    </div>
  );
}
