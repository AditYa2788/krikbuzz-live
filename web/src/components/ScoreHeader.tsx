import type { Ball, Score } from '../types';
import type { Connection } from '../useMatch';
import { BallBadge } from './Feed';

const STATUS: Record<Connection, string> = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };

export function ScoreHeader({ score, balls, connection, children }: { score: Score | null; balls: Ball[]; connection: Connection; children: React.ReactNode }) {
  const newest = balls[0];
  const thisOver = newest ? balls.filter((b) => b.cycle === newest.cycle && b.innings === newest.innings && b.over === newest.over).reverse() : [];
  const batter = (name: string) => score?.current.batters.find((b) => b.name === name);
  return (
    <header className="sticky top-0 z-10 bg-pitch text-white shadow-md">
      <div className="mx-auto max-w-5xl px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold">Krikbuzz Live</h1>
          <div className="flex items-center gap-2">
            <span role="status" className={`rounded px-2 py-1 text-xs font-bold ${connection === 'live' ? 'bg-ball' : 'bg-amber-300 text-ink'}`}>{STATUS[connection]}</span>
            {children}
          </div>
        </div>
        {!score ? <div role="status" aria-label="Loading the score" className="mt-3 h-24 animate-pulse rounded bg-white/10" /> : (
          <>
            <p className="mt-2 text-sm text-white/80">{score.title}, simulated T20, innings {score.innings}</p>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-xl font-semibold">{score.current.battingTeam}</span>
              <span className="text-4xl font-extrabold tabular-nums">{score.current.runs}/{score.current.wickets}</span>
              <span className="tabular-nums">{score.current.overs} overs</span>
              <span className="text-white/80 tabular-nums">Run rate {score.current.runRate.toFixed(2)}</span>
            </div>
            <p className="text-sm">
              {score.result ?? (score.target !== null
                ? `Need ${score.runsNeeded} from ${score.ballsLeft} balls. Target ${score.target}, required rate ${score.requiredRate?.toFixed(2)}`
                : `${score.current.bowlingTeam} bowling`)}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="tabular-nums">
                {[score.striker, score.nonStriker].map((name, i) => (
                  <span key={name} className="mr-3">{name}{i === 0 && <span aria-label="on strike">*</span>} {batter(name)?.runs ?? 0} ({batter(name)?.balls ?? 0})</span>
                ))}
              </p>
              <ol aria-label="This over" className="flex gap-1">{thisOver.map((ball) => <li key={ball.seq}><BallBadge ball={ball} small /></li>)}</ol>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
