import { lazy, Suspense, useState, type ComponentType } from 'react';
import type { SprintReplayProps } from './SprintReplay';

// React.lazy remembers the first outcome, including a failed asset request.
// Keep that outcome local to this mounted run. Only an explicit retry swaps
// the loader. An ordinary result refresh must preserve the player's clock.
function createPlayer() {
  return lazy<ComponentType<SprintReplayProps & {onRetry: () => void}>>(() =>
    import('./SprintReplay').catch(() => ({
      default: ({onRetry}: {onRetry: () => void}) => <div>
        <p role="status">Die Wiedergabe konnte nicht geladen werden.</p>
        <button type="button" className="aero-button" onClick={onRetry}>Replay erneut laden</button>
      </div>,
    }))
  );
}

export function ReplayPanel(props: SprintReplayProps) {
  const [Player, setPlayer] = useState(createPlayer);
  return <Suspense fallback={<p role="status">Wiedergabe lädt …</p>}>
    <Player {...props} onRetry={() => setPlayer(createPlayer)}/>
  </Suspense>;
}
