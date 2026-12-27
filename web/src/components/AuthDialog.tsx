import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Session } from '../types';
import { ErrorNote } from './ui';

const input = 'mt-1.5 min-h-12 w-full rounded-lg border border-soft/50 bg-white px-3.5 font-normal';
const label = 'block text-sm font-semibold';

export function AuthDialog({ onClose, onSession }: { onClose: () => void; onSession: (session: Session) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const isLogin = mode === 'login';
  // showModal() keeps keyboard focus inside, and Escape closes it.
  // It would focus the close button first, so move focus to the email box.
  useEffect(() => { dialog.current?.showModal(); email.current?.focus(); }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(null);
    try { onSession(await api<Session>(`/auth/${mode}`, form)); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="auth-title" className="m-auto w-[min(26rem,92vw)] overflow-y-auto rounded-2xl bg-card p-0 text-ink shadow-2xl backdrop:bg-black/60">
      <header className="flex items-start justify-between gap-3 bg-pitch px-6 py-5 text-white">
        <div>
          <h2 id="auth-title" className="text-2xl font-bold">{isLogin ? 'Welcome back' : 'Join the match'}</h2>
          <p className="mt-1 text-sm text-white/85">Predict overs, climb the leaderboard and chat with fans.</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/15">
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5L5 15" /></svg>
        </button>
      </header>
      <div className="p-6">
        <div role="group" aria-label="Log in or sign up" className="grid grid-cols-2 gap-1 rounded-lg bg-line/50 p-1">
          {(['login', 'signup'] as const).map((option) => (
            <button key={option} type="button" aria-pressed={mode === option} onClick={() => { setMode(option); setError(null); }}
              className={`min-h-11 rounded-md text-sm font-semibold ${mode === option ? 'bg-white text-ink shadow-sm' : 'text-ink/80 hover:text-ink'}`}>
              {option === 'login' ? 'Log in' : 'Sign up'}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {!isLogin && <label className={label}>Name<input name="name" required maxLength={60} autoComplete="nickname" className={input} /></label>}
          <label className={label}>Email<input ref={email} name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={input} /></label>
          <div>
            <label htmlFor="auth-password" className={label}>Password</label>
            <div className="relative">
              <input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} required minLength={isLogin ? 1 : 6} aria-describedby={isLogin ? undefined : 'password-hint'}
                autoComplete={isLogin ? 'current-password' : 'new-password'} className={`${input} pr-18`} />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}
                className="absolute bottom-0.5 right-1 min-h-11 rounded-md px-3 text-sm font-semibold text-pitch hover:underline">{showPassword ? 'Hide' : 'Show'}</button>
            </div>
            {!isLogin && <p id="password-hint" className="mt-1.5 text-sm text-soft">At least 6 characters</p>}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button className="min-h-12 w-full rounded-lg bg-pitch px-4 font-semibold text-white hover:bg-pitch/90 disabled:opacity-60" disabled={busy}>
            {busy ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}
          </button>
        </form>
      </div>
    </dialog>
  );
}
