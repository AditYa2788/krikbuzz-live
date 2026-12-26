import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { ErrorNote, plainButton } from './ui';

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function NotifyButton() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (supported) void navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(Boolean(s)));
  }, []);
  if (!supported) return <p className="text-sm text-soft">Wicket alerts need a browser with push notifications. On iPhone, add this site to your Home Screen first.</p>;

  const toggle = async () => {
    setBusy(true); setError(null);
    try {
      const { pushManager } = await navigator.serviceWorker.ready;
      const existing = await pushManager.getSubscription();
      if (existing) {
        await api('/push/unsubscribe', { endpoint: existing.endpoint });
        await existing.unsubscribe();
        return setOn(false);
      }
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings.');
      const { key } = await api<{ key: string }>('/push/key');
      await api('/push/subscribe', await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      setOn(true);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <button className={plainButton} aria-pressed={on} disabled={busy} onClick={toggle}>{busy ? (on ? 'Turning off' : 'Turning on') : on ? 'Turn off wicket alerts' : 'Get wicket alerts'}</button>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
