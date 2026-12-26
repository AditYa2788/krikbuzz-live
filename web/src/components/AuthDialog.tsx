import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import type { Session } from '../types';
import { ErrorNote, field, plainButton, primaryButton } from './ui';

export function AuthDialog({ onClose, onSession }: { onClose: () => void; onSession: (session: Session) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // showModal() keeps keyboard focus inside, and Escape closes it.
  useEffect(() => { dialog.current?.showModal(); }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(null);
    try { onSession(await api<Session>(`/auth/${mode}`, form)); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="auth-title" className="m-auto w-[min(24rem,92vw)] rounded bg-card p-5 text-ink backdrop:bg-black/60">
      <h2 id="auth-title" className="text-xl font-bold">{mode === 'login' ? 'Log in' : 'Create an account'}</h2>
      <form onSubmit={submit} className="mt-4 space-y-3">
        {mode === 'signup' && <label className="block text-sm font-semibold">Name<input name="name" required maxLength={60} autoComplete="nickname" className={field} /></label>}
        <label className="block text-sm font-semibold">Email<input name="email" type="email" required autoComplete="email" className={field} /></label>
        <label className="block text-sm font-semibold">Password<input name="password" type="password" required minLength={mode === 'signup' ? 6 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={field} /></label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className={`${primaryButton} w-full`} disabled={busy}>{mode === 'login' ? 'Log in' : 'Sign up'}</button>
      </form>
      <div className="mt-3 flex justify-between gap-2">
        <button className="min-h-11 text-sm font-semibold underline" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); }}>{mode === 'login' ? 'New here? Sign up' : 'Have an account? Log in'}</button>
        <button className={plainButton} onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}
