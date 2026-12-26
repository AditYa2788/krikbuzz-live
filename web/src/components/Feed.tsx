import type { Ball } from '../types';
import { Skeleton } from './ui';

const EXTRA: Record<string, string> = { wide: 'wd', 'no-ball': 'nb', bye: 'b', 'leg-bye': 'lb' };

export function describe(ball: Ball): string {
  if (ball.wicket) return `Wicket, ${ball.dismissed} ${ball.wicketKind}`;
  const runs = ball.runs === 0 ? 'No run' : `${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}`;
  return ball.extraType ? `${runs}, ${ball.extraType}` : runs;
}

export function BallBadge({ ball, small = false }: { ball: Ball; small?: boolean }) {
  const text = ball.wicket ? 'W' : ball.extraType ? `${ball.runs > 1 ? ball.runs : ''}${EXTRA[ball.extraType]}` : String(ball.runs);
  const colour = ball.wicket ? 'bg-ball text-white' : ball.runsBat === 6 ? 'bg-six text-white' : ball.runsBat === 4 ? 'bg-four text-white' : 'bg-[#e9e1cd] text-ink';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${colour} ${small ? 'size-7 text-xs' : 'size-10 text-sm'}`}>
      <span aria-hidden="true">{text}</span><span className="sr-only">{describe(ball)}</span>
    </span>
  );
}

export function Feed({ balls }: { balls: Ball[] }) {
  return (
    <section aria-labelledby="feed-title">
      <h2 id="feed-title" className="mb-2 text-lg font-bold">Ball by ball</h2>
      {balls.length === 0 ? <Skeleton rows={6} label="Loading the latest balls" /> : (
        <ol className="divide-y divide-line rounded border border-line bg-card">
          {balls.map((ball) => (
            <li key={ball.seq} className={`arrive flex gap-3 p-3 ${ball.wicket ? 'bg-ball/5' : ''}`}>
              <span className="w-10 shrink-0 pt-2 text-sm text-soft tabular-nums">{ball.display}</span>
              <BallBadge ball={ball} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-soft">{ball.bowler} to {ball.batter}</p>
                <p>{ball.commentary ?? describe(ball)}</p>
              </div>
              <span className="shrink-0 pt-2 text-sm font-semibold tabular-nums">{ball.scoreAfter.runs}/{ball.scoreAfter.wickets}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
