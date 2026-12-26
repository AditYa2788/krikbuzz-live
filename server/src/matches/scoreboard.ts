import { battingTeam, bowlingTeam, LEGAL_BALLS, MAX_WICKETS } from '../simulator/engine.js';
import { formatOvers, type Delivery } from './types.js';

export interface BatterLine { name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }
export interface BowlerLine { name: string; legalBalls: number; overs: string; runs: number; wickets: number }
export interface InningsCard {
  innings: number; battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; legalBalls: number; overs: string; runRate: number; extras: number;
  complete: boolean; batters: BatterLine[]; bowlers: BowlerLine[];
}
export interface Scoreboard {
  cycle: number;
  /** The innings being played. It is 2 as soon as the first innings is complete. */
  innings: number;
  current: InningsCard;
  inningsCards: InningsCard[];
  target: number | null;
  runsNeeded: number | null;
  ballsLeft: number;
  requiredRate: number | null;
  finished: boolean;
  result: string | null;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
/** Runs per over. Overs are counted as balls / 6, because "3.3 overs" means 3.5. */
export const runRate = (runs: number, legalBalls: number) => (legalBalls === 0 ? 0 : round2((runs * 6) / legalBalls));

function inningsCard(cycle: number, innings: number, balls: Delivery[], target: number | null): InningsCard {
  const batters = new Map<string, BatterLine>();
  const bowlers = new Map<string, BowlerLine>();
  const batter = (name: string) => {
    if (!batters.has(name)) batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
    return batters.get(name)!;
  };
  let runs = 0, wickets = 0, legalBalls = 0, extras = 0;

  for (const ball of balls) {
    runs += ball.runsBat + ball.extras;
    extras += ball.extras;
    if (ball.legal) legalBalls += 1;
    if (ball.wicket) wickets += 1;

    const striker = batter(ball.batter);
    batter(ball.nonStriker);
    striker.runs += ball.runsBat;
    // A batter faces every ball except a wide.
    if (ball.extraType !== 'wide') striker.balls += 1;
    if (ball.runsBat === 4) striker.fours += 1;
    if (ball.runsBat === 6) striker.sixes += 1;
    if (ball.dismissed) batter(ball.dismissed).out = true;

    if (!bowlers.has(ball.bowler)) bowlers.set(ball.bowler, { name: ball.bowler, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0 });
    const bowler = bowlers.get(ball.bowler)!;
    if (ball.legal) bowler.legalBalls += 1;
    bowler.overs = formatOvers(bowler.legalBalls);
    // Byes and leg-byes are not the bowler's fault. Run outs are not the bowler's wicket.
    bowler.runs += ball.runsBat + (ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ball.extras);
    if (ball.wicket && ball.wicketKind !== 'run out') bowler.wickets += 1;
  }

  return {
    innings, runs, wickets, legalBalls, extras,
    battingTeam: battingTeam(cycle, innings).name,
    bowlingTeam: bowlingTeam(cycle, innings).name,
    overs: formatOvers(legalBalls),
    runRate: runRate(runs, legalBalls),
    complete: wickets >= MAX_WICKETS || legalBalls >= LEGAL_BALLS || (target !== null && runs >= target),
    batters: [...batters.values()],
    bowlers: [...bowlers.values()],
  };
}

function describeResult(first: InningsCard, second: InningsCard): string {
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  if (second.runs > first.runs) return `${second.battingTeam} won by ${plural(MAX_WICKETS - second.wickets, 'wicket')}`;
  if (second.runs < first.runs) return `${first.battingTeam} won by ${plural(first.runs - second.runs, 'run')}`;
  return 'Match tied';
}

/** The whole scoreboard, worked out from one match's balls. The balls are the source of truth. */
export function computeScoreboard(cycle: number, balls: Delivery[]): Scoreboard {
  const first = inningsCard(cycle, 1, balls.filter((ball) => ball.innings === 1), null);
  const target = first.complete ? first.runs + 1 : null;
  if (target === null) {
    return {
      cycle, innings: 1, current: first, inningsCards: [first], target: null, runsNeeded: null,
      ballsLeft: LEGAL_BALLS - first.legalBalls, requiredRate: null, finished: false, result: null,
    };
  }
  const second = inningsCard(cycle, 2, balls.filter((ball) => ball.innings === 2), target);
  const runsNeeded = Math.max(0, target - second.runs);
  const ballsLeft = LEGAL_BALLS - second.legalBalls;
  return {
    cycle, innings: 2, current: second, inningsCards: [first, second], target, runsNeeded, ballsLeft,
    requiredRate: second.complete ? null : runRate(runsNeeded, ballsLeft),
    finished: second.complete,
    result: second.complete ? describeResult(first, second) : null,
  };
}
