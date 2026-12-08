import { useEffect, useState } from 'react';
import type { ClientView } from '@wiki-sprint/shared';
import { Segmented } from '../screens/lobby/SettingsPanel';
import { useSession } from '../state/store';
import { presenterNoticeText, t } from '../text/id';

type Use = 'play' | 'present';

/** The host's choice for their own device: play along, or be the room's big screen. */
export function PresenterChoice({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  // The choice on its way to the server; shown until a view reflects it, dropped on a refusal.
  // An accepted change can reach this device a tick after its answer.
  const [pending, setPending] = useState<Use | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const current: Use = view.you.role === 'presenter' ? 'present' : 'play';
  useEffect(() => {
    if (pending === current) setPending(null);
  }, [pending, current]);
  if (!view.you.isHost) return null;

  async function choose(use: Use): Promise<void> {
    setPending(use);
    setNotice(null);
    const ack = await send('host:presenter', { on: use === 'present' }, { quiet: true });
    if (ack.ok) return;
    setPending(null);
    setNotice(presenterNoticeText(ack.reason, view.settings.capacity));
  }

  return (
    <div className="presenter-choice">
      <Segmented<Use>
        legend={t.lobby.deviceLegend}
        name="device-use"
        value={pending ?? current}
        options={[
          { value: 'play', label: t.lobby.playMode },
          { value: 'present', label: t.lobby.presenterMode },
        ]}
        disabled={pending !== null}
        onChange={(use) => void choose(use)}
      />
      {notice !== null && (
        <p role="alert" className="notice mt-3">
          {notice}
        </p>
      )}
    </div>
  );
}
