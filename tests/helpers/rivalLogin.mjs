import { createAuthSessionLifetime } from '../../src/lib/authSessionLifetime.ts';

// The screen's login stays fixed even if the SDK reads a different session.
export function rivalLogin(active) {
  const lifetime = createAuthSessionLifetime();
  return {signal:lifetime.update(active), abort:lifetime.close};
}
