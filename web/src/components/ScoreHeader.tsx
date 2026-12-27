import type { Ball, Score } from '../types';
import type { Connection } from '../useMatch';
import { BallBadge } from './Feed';

const STATUS: Record<Connection, string> = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };

export function ScoreHeader({ score, balls, connection, children }: { score: Score | null; balls: Ball[]; connection: Connection; children: React.ReactNode }) {
  const newest = balls[0];
  const thisOver = newest ? balls.filter((b) => b.cycle === newest.cycle && b.innings === newest.innings && b.over === newest.over).reverse() : [];
  const batter = (name: string) => score?.current.batters.find((b) => b.name === name);
  // Between innings the newest ball belongs to the old innings, so nobody is bowling yet.
  const bowler = newest?.innings === score?.innings ? score?.current.bowlers.find((b) => b.name === newest?.bowler) : undefined;
  // Extras can make an over long: a phone shows its latest 6 balls, a computer 8.
  // On a phone the title bar scrolls away, so that only the score stays on screen.
  return (
    <header className="sticky -top-20 md:top-0 z-10 bg-pitch text-white shadow-md">
      <div className="border-b border-white/15">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6"><circle cx="12" cy="12" r="11" fill="var(--color-ball)" /><path d="M8 2.5c3.5 6 3.5 13 0 19M12 2c3.5 6 3.5 14 0 20" fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="2 1.4" /></svg>
            Krikbuzz Live
          </h1>
          <div className="flex items-center gap-2">
            <span role="status" className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${connection === 'live' ? 'bg-ball' : 'bg-amber-300 text-ink'}`}>
              {connection === 'live' && <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-white" />}{STATUS[connection]}
            </span>
            {children}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-5xl px-4 py-3">
        {!score ? <div role="status" aria-label="Loading the score" className="h-28 animate-pulse rounded-lg bg-white/10" /> : (
          <div className="grid items-center gap-x-6 gap-y-2 md:grid-cols-[1fr_24rem]">
            <div>
              <p className="text-sm text-white/80">{score.title}, simulated T20, innings {score.innings}</p>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-xl font-bold md:text-3xl">{score.current.battingTeam}</span>
                <span className="text-4xl font-extrabold tabular-nums md:text-6xl">{score.current.runs}/{score.current.wickets}</span>
                <span className="font-semibold tabular-nums md:text-xl">{score.current.overs} overs</span>
              </div>
              <p className="text-sm font-semibold text-highlight md:mt-1 md:text-base">
                {score.result ?? (score.target !== null
                  ? `Need ${score.runsNeeded} from ${score.ballsLeft} balls. Target ${score.target}`
                  : `${score.current.bowlingTeam} bowling`)}
              </p>
              <p className="text-sm text-white/85 tabular-nums">
                Run rate <b className="text-white">{score.current.runRate.toFixed(2)}</b>
                {!score.result && score.requiredRate !== null && <span className="ml-4">Required rate <b className="text-white">{score.requiredRate.toFixed(2)}</b></span>}
              </p>
            </div>
            <div className="min-w-0 rounded-lg bg-white/10 px-3 py-2 text-sm tabular-nums">
              <ul aria-label="Batting now" className="grid grid-cols-2 gap-x-4 md:grid-cols-1 md:gap-y-1">
                {[score.striker, score.nonStriker].map((name, i) => (
                  <li key={name} className="flex min-w-0 justify-between gap-2">
                    <span className={`truncate ${i === 0 ? 'font-bold' : 'text-white/85'}`}>{name}{i === 0 && <span aria-label="on strike" className="text-highlight"> *</span>}</span>
                    <span className="shrink-0"><b>{batter(name)?.runs ?? 0}</b> ({batter(name)?.balls ?? 0})</span>
                  </li>
                ))}
              </ul>
              <div className="mt-1.5 flex min-h-8 items-center justify-between gap-3 border-t border-white/15 pt-1.5">
                <p className="flex min-w-0 gap-1.5 text-white/85">
                  <span className="truncate">{bowler ? bowler.name.split(' ').at(-1) : 'Last over'}</span>
                  {bowler && <b className="text-white">{bowler.wickets}/{bowler.runs}</b>}
                </p>
                <ol aria-label={bowler ? 'This over' : 'Last over'} className="flex shrink-0 gap-1">{thisOver.slice(-8).map((ball) => <li key={ball.seq} className="max-md:nth-last-[n+7]:hidden"><BallBadge ball={ball} small /></li>)}</ol>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
