import { describe, expect, it } from 'vitest';
import { computeScoreboard } from '../src/matches/scoreboard.js';
import type { Delivery } from '../src/matches/types.js';
import { applyBall, drawBall, startMatch } from '../src/simulator/engine.js';

/** Small seeded random generator, so failures can be repeated. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function playMatch(seed: number, cycle = 1) {
  const random = seeded(seed);
  const balls: Delivery[] = [];
  let state = startMatch(cycle);
  while (!state.finished) {
    const next = drawBall(state, random);
    balls.push(next);
    state = applyBall(state, next);
  }
  return { balls, state };
}

describe('simulator engine', () => {
  it('always finishes, and agrees with the scoreboard on every match', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const { balls, state } = playMatch(seed, (seed % 6) + 1);
      const board = computeScoreboard(state.cycle, balls);
      expect(board.finished).toBe(true);
      expect(board.current).toMatchObject({ runs: state.runs, wickets: state.wickets, legalBalls: state.legalBalls });
      for (const card of board.inningsCards) {
        expect(card.legalBalls).toBeLessThanOrEqual(120);
        expect(card.wickets).toBeLessThanOrEqual(10);
        for (const bowler of card.bowlers) expect(bowler.legalBalls).toBeLessThanOrEqual(24);
      }
      for (const { batter, nonStriker } of balls) expect(batter).not.toBe(nonStriker);
    }
  });

  it('rebuilds the same state by folding the stored balls (restart)', () => {
    const { balls } = playMatch(7);
    const half = balls.slice(0, 100);
    const rebuilt = half.reduce(applyBall, startMatch(1));
    const next = drawBall(rebuilt, () => 0);
    expect(next).toMatchObject({ over: balls[100]!.over, ballInOver: balls[100]!.ballInOver, batter: balls[100]!.batter, bowler: balls[100]!.bowler });
  });

  it('rotates strike on odd runs and at the end of an over', () => {
    const state = startMatch(1);
    const bowl = (runsBat: number) => ({ ...drawBall(state, () => 0), runsBat });
    expect(applyBall(state, bowl(1)).striker).toBe(state.nonStriker);
    expect(applyBall(state, bowl(4)).striker).toBe(state.striker);
    const lastBall = { ...state, legalBalls: 5 };
    expect(applyBall(lastBall, bowl(0)).striker).toBe(state.nonStriker);
    expect(applyBall(lastBall, bowl(1)).striker).toBe(state.striker);
  });

  it('can force a wicket', () => {
    expect(drawBall(startMatch(1), Math.random, true)).toMatchObject({ wicket: true, legal: true });
  });
});
