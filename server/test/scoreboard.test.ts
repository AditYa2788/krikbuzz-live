import { describe, expect, it } from 'vitest';
import { computeScoreboard } from '../src/matches/scoreboard.js';
import { ball, times, wicket } from './helpers.js';

const wide = () => ball({ legal: false, extras: 1, extraType: 'wide' });

describe('computeScoreboard', () => {
  it('starts at 0/0 with a run rate of 0', () => {
    expect(computeScoreboard(1, []).current).toMatchObject({ runs: 0, wickets: 0, overs: '0.0', runRate: 0 });
  });

  it('adds wides and no-balls to the total but not to the over', () => {
    const card = computeScoreboard(1, [ball({ runsBat: 4 }), wide(), ball({ legal: false, runsBat: 6, extras: 1, extraType: 'no-ball' })]).current;
    expect(card).toMatchObject({ runs: 12, overs: '0.1', extras: 2 });
    expect(card.batters[0]).toMatchObject({ runs: 10, balls: 2 });
  });

  it('works out the run rate from balls, not from the overs text', () => {
    // 28 runs in 3.3 overs is 28 / 3.5 = 8.00, not 28 / 3.3.
    expect(computeScoreboard(1, [...times(7, () => ball({ runsBat: 4 })), ...times(14, () => ball())]).current)
      .toMatchObject({ overs: '3.3', runRate: 8 });
  });

  it('charges bowlers correctly', () => {
    const balls = [ball({ extras: 1, extraType: 'leg-bye' }), wide(), wicket(), wicket({ wicketKind: 'run out' })];
    expect(computeScoreboard(1, balls).current.bowlers[0]).toMatchObject({ runs: 1, wickets: 1, overs: '0.3' });
  });

  it('ends an innings after 120 legal balls and sets the target', () => {
    const board = computeScoreboard(1, [wide(), ...times(120, () => ball({ runsBat: 1 }))]);
    expect(board).toMatchObject({ innings: 2, target: 122, runsNeeded: 122, ballsLeft: 120, requiredRate: 6.1 });
  });

  it('ends an innings when all are out', () => {
    expect(computeScoreboard(1, times(10, () => wicket()))).toMatchObject({ innings: 2, target: 1 });
  });

  const first = times(10, () => wicket({ runsBat: 0 })).concat();
  const firstWith10 = [ball({ runsBat: 6 }), ball({ runsBat: 4 }), ...first];

  it('reports a successful chase by wickets', () => {
    const board = computeScoreboard(1, [...firstWith10, wicket({ innings: 2 }), ...times(2, () => ball({ innings: 2, runsBat: 6 }))]);
    expect(board).toMatchObject({ finished: true, result: 'Australia won by 9 wickets', runsNeeded: 0, requiredRate: null });
  });

  it('reports a failed chase by runs, and a tie', () => {
    const out = times(10, () => wicket({ innings: 2 }));
    expect(computeScoreboard(1, [...firstWith10, ...out]).result).toBe('India won by 10 runs');
    expect(computeScoreboard(1, [...firstWith10, ball({ innings: 2, runsBat: 6 }), ball({ innings: 2, runsBat: 4 }), ...out]).result).toBe('Match tied');
  });
});
