import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { savedSession, saveSession } from './api';
import { Ask } from './components/Ask';
import { AuthDialog } from './components/AuthDialog';
import { Chat } from './components/Chat';
import { describe, Feed } from './components/Feed';
import { Leaderboard } from './components/Leaderboard';
import { NotifyButton } from './components/NotifyButton';
import { Predict } from './components/Predict';
import { Scorecard } from './components/Scorecard';
import { ScoreHeader } from './components/ScoreHeader';
import type { Session } from './types';
import { useMatch } from './useMatch';

const TABS = ['Predict', 'Leaders', 'Chat', 'Ask', 'Card'] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const match = useMatch();
  const [session, setSession] = useState<Session | null>(savedSession);
  const [showAuth, setShowAuth] = useState(false);
  const [tab, setTab] = useState<Tab>('Predict');
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const user = session?.user ?? null;
  const login = () => setShowAuth(true);
  const changeSession = (next: Session | null) => { saveSession(next); setSession(next); setShowAuth(false); };

  useEffect(() => {
    const expired = () => { changeSession(null); setShowAuth(true); };
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);

  // Reading out every ball would never stop, so screen readers hear only the big moments.
  const newest = match.balls[0];
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (!newest || match.connection !== 'live') return;
    const overEnd = newest.legal && newest.scoreAfter.overs.endsWith('.0');
    if (newest.wicket || newest.runsBat >= 4 || overEnd) {
      setAnnouncement(`${describe(newest)}. ${newest.scoreAfter.runs} for ${newest.scoreAfter.wickets} after ${newest.scoreAfter.overs} overs.`);
    }
  }, [newest?.seq]);

  const moveTab = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!;
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <ScoreHeader score={match.score} balls={match.balls} connection={match.connection}>
        {user ? <button className="min-h-9 rounded border border-white/40 px-3 text-sm" onClick={() => changeSession(null)}>Log out<span className="sr-only"> {user.name}</span></button>
          : <button className="min-h-9 rounded bg-white px-3 text-sm font-semibold text-pitch" onClick={login}>Log in</button>}
      </ScoreHeader>
      <p aria-live="polite" className="sr-only">{announcement}</p>
      {(match.connection === 'offline' || match.connection === 'reconnecting') && (
        <p role="status" className="bg-amber-200 px-4 py-2 text-center text-sm font-semibold">
          {match.connection === 'offline' ? 'You are offline. This is the last score we saved.' : 'Connection lost. Reconnecting, and you will get every ball you missed.'}
        </p>
      )}
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-4 md:grid-cols-[1fr_24rem]">
        <div className="order-2 min-w-0 md:order-1"><Feed balls={match.balls} /></div>
        <aside className="order-1 min-w-0 md:order-2" aria-label="Match centre">
          <div role="tablist" aria-label="Match centre" className="grid grid-cols-5" onKeyDown={moveTab}>
            {TABS.map((name) => (
              <button key={name} ref={(el) => { tabRefs.current[name] = el; }} role="tab" id={`tab-${name}`} aria-selected={tab === name} aria-controls="panel" tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}
                className={`min-h-11 rounded-t text-sm font-semibold ${tab === name ? 'border border-b-0 border-line bg-card' : 'text-soft hover:text-ink'}`}>{name}</button>
            ))}
          </div>
          <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} className="rounded-b border border-line bg-card p-4">
            {tab === 'Predict' && <Predict score={match.score} lastResult={match.lastResult} user={user} onLogin={login} />}
            {tab === 'Leaders' && <Leaderboard rows={match.leaderboard} user={user} />}
            {tab === 'Chat' && <Chat messages={match.chat} user={user} onLogin={login} />}
            {tab === 'Ask' && <Ask />}
            {tab === 'Card' && <Scorecard score={match.score} summaries={match.summaries} />}
          </div>
          <div className="mt-4"><NotifyButton /></div>
        </aside>
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-soft">The match is simulated, and so are all scores and player figures.{match.instance && ` Connected to ${match.instance}.`}</footer>
      {showAuth && <AuthDialog onClose={() => setShowAuth(false)} onSession={changeSession} />}
    </>
  );
}
