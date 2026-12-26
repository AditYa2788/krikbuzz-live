import type { Delivery, ExtraType, WicketKind } from '../matches/types.js';
import { fixtureFor, type Team } from './fixtures.js';

export const LEGAL_BALLS = 120; // 20 overs
export const MAX_WICKETS = 10;

export interface MatchState {
  cycle: number;
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: string;
  nonStriker: string;
  nextBatter: number;
  target: number | null;
  finished: boolean;
}

function startInnings(cycle: number, innings: number, target: number | null): MatchState {
  const { players } = battingTeam(cycle, innings);
  return {
    cycle, innings, target,
    runs: 0, wickets: 0, legalBalls: 0,
    striker: players[0]!, nonStriker: players[1]!, nextBatter: 2,
    finished: false,
  };
}

export const startMatch = (cycle: number): MatchState => startInnings(cycle, 1, null);

export function battingTeam(cycle: number, innings: number): Team {
  const fixture = fixtureFor(cycle);
  return innings === 1 ? fixture.battingFirst : fixture.battingSecond;
}

export const bowlingTeam = (cycle: number, innings: number): Team => battingTeam(cycle, innings === 1 ? 2 : 1);

/** Five bowlers in turn: a new one every over, and exactly four overs each. */
export function bowlerFor(state: MatchState): string {
  const bowlers = bowlingTeam(state.cycle, state.innings).players.slice(-5);
  return bowlers[Math.floor(state.legalBalls / 6) % bowlers.length]!;
}

/** Picks a key with probability proportional to its weight. */
function pick<T extends string>(weights: Record<T, number>, random: () => number): T {
  const entries = Object.entries(weights) as [T, number][];
  let roll = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1]![0];
}

const OUTCOMES = {
  '0': 33, '1': 34, '2': 7, '3': 0.5, '4': 11, '6': 5,
  wide: 3, 'no-ball': 0.5, bye: 0.5, 'leg-bye': 1, wicket: 4.5,
};
const WICKETS: Record<WicketKind, number> = { caught: 60, bowled: 20, lbw: 12, 'run out': 8 };
const NO_BALL_RUNS = { '0': 50, '1': 30, '4': 14, '6': 6 };

/** Decides what the next ball is. Pure apart from `random`, which tests replace. */
export function drawBall(state: MatchState, random: () => number = Math.random, forceWicket = false): Delivery {
  const outcome = forceWicket ? 'wicket' : pick(OUTCOMES, random);
  const ball: Delivery = {
    cycle: state.cycle,
    innings: state.innings,
    over: Math.floor(state.legalBalls / 6) + 1,
    ballInOver: (state.legalBalls % 6) + 1,
    legal: outcome !== 'wide' && outcome !== 'no-ball',
    batter: state.striker,
    nonStriker: state.nonStriker,
    bowler: bowlerFor(state),
    runsBat: 0, extras: 0, extraType: null,
    wicket: false, wicketKind: null, dismissed: null,
  };
  if (outcome === 'wicket') {
    return { ...ball, wicket: true, wicketKind: pick(WICKETS, random), dismissed: state.striker };
  }
  if (outcome === 'wide' || outcome === 'no-ball' || outcome === 'bye' || outcome === 'leg-bye') {
    const runsBat = outcome === 'no-ball' ? Number(pick(NO_BALL_RUNS, random)) : 0;
    return { ...ball, runsBat, extras: 1, extraType: outcome satisfies ExtraType };
  }
  return { ...ball, runsBat: Number(outcome) };
}

/**
 * Moves the match forward by one ball. Folding this over the stored balls
 * rebuilds the exact state, which is how the simulator resumes after a restart.
 */
export function applyBall(state: MatchState, ball: Delivery): MatchState {
  const next = { ...state };
  next.runs += ball.runsBat + ball.extras;
  if (ball.legal) next.legalBalls += 1;

  if (ball.wicket) {
    next.wickets += 1;
    const incoming = battingTeam(state.cycle, state.innings).players[state.nextBatter];
    if (incoming) {
      if (ball.dismissed === state.nonStriker) next.nonStriker = incoming;
      else next.striker = incoming;
      next.nextBatter += 1;
    }
  }

  // Batters change ends on odd runs. The automatic extra for a wide or no-ball is not run.
  const ran = ball.runsBat + (ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? ball.extras : 0);
  const overEnded = ball.legal && next.legalBalls % 6 === 0;
  if ((ran % 2 === 1) !== overEnded) {
    [next.striker, next.nonStriker] = [next.nonStriker, next.striker];
  }

  const chased = next.target !== null && next.runs >= next.target;
  if (next.wickets < MAX_WICKETS && next.legalBalls < LEGAL_BALLS && !chased) return next;
  if (state.innings === 1) return startInnings(state.cycle, 2, next.runs + 1);
  return { ...next, finished: true };
}
