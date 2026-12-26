import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorText, MATCH } from '../api';
import type { Bucket, OverRef, OverResult, Prediction, Score, User } from '../types';
import { Empty, ErrorNote, primaryButton } from './ui';

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
const same = (a: OverRef, b: OverRef) => a.innings === b.innings && a.over === b.over;

export function Predict({ score, lastResult, user, onLogin }: { score: Score | null; lastResult: OverResult | null; user: User | null; onLogin: () => void }) {
  const [mine, setMine] = useState<Prediction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = score?.openOver ?? null;

  const load = useCallback(async () => {
    if (!user) return setMine([]);
    try { setMine((await api<{ predictions: Prediction[] }>(`${MATCH}/predictions/me`)).predictions); } catch (err) { setError(errorText(err)); }
  }, [user]);
  // Load again after every scored over, to pick up the points.
  useEffect(() => { void load(); }, [load, lastResult]);
  useEffect(() => setError(null), [open?.innings, open?.over]);

  const pick = open && mine.find((p) => p.cycle === score?.cycle && same(p, open));
  const choose = async (bucket: Bucket) => {
    if (!user) return onLogin();
    if (!open) return;
    setBusy(true); setError(null);
    try {
      const { prediction } = await api<{ prediction: Prediction }>(`${MATCH}/predictions`, { ...open, bucket });
      setMine((list) => [prediction, ...list]);
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.code === 'DUPLICATE_PREDICTION') void load();
    } finally { setBusy(false); }
  };
  const done = score ? score.current.legalBalls % 6 : 0;
  const ballsToLock = score && open && open.innings === score.innings && open.over > Math.floor(score.current.legalBalls / 6) + 1 ? 6 - done : null;

  return (
    <div className="space-y-5">
      {!open ? <Empty>No more overs to predict in this match. The next match starts soon.</Empty> : (
        <section aria-labelledby="predict-title">
          <h3 id="predict-title" className="text-lg font-bold">Over {open.over}, innings {open.innings}: how many runs?</h3>
          <p className="text-sm text-soft">Locks at its first ball{ballsToLock ? `, after ${ballsToLock} more legal ${ballsToLock === 1 ? 'ball' : 'balls'}` : ''}. 10 points for the right range, 3 for the one next to it.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((bucket) => (
              <button key={bucket} disabled={busy || Boolean(pick)} aria-pressed={pick?.bucket === bucket} onClick={() => choose(bucket)}
                className={`min-h-16 rounded border-2 text-lg font-bold ${pick?.bucket === bucket ? 'border-pitch bg-pitch text-white' : 'border-line bg-card enabled:hover:border-pitch disabled:text-soft'}`}>{bucket}</button>
            ))}
          </div>
          <p aria-live="polite" className="mt-2 min-h-6 text-sm">{pick ? `You picked ${pick.bucket}. Good luck!` : ''}</p>
          {error && <ErrorNote>{error}</ErrorNote>}
          {!user && <button className={primaryButton} onClick={onLogin}>Log in to predict</button>}
        </section>
      )}
      {lastResult && <p className="rounded bg-paper p-3 text-sm">Over {lastResult.over} went for <strong>{lastResult.runs}</strong> ({lastResult.bucket}).</p>}
      {user && (
        <section aria-labelledby="mine-title">
          <h3 id="mine-title" className="font-bold">Your predictions</h3>
          {mine.length === 0 ? <Empty>You have not predicted an over yet.</Empty> : (
            <ul className="divide-y divide-line text-sm">{mine.slice(0, 10).map((p) => (
              <li key={p.id} className="flex justify-between py-2"><span>Match {p.cycle}, innings {p.innings}, over {p.over}: {p.bucket}</span>
                <strong>{p.points !== null ? `${p.points} points` : p.cycle === score?.cycle ? 'Waiting' : 'Not bowled'}</strong></li>
            ))}</ul>
          )}
        </section>
      )}
    </div>
  );
}
