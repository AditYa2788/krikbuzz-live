import { describe, expect, it } from 'vitest';
import { bucketFor, nextOpenOver, pointsFor } from '../src/predictions/rules.js';
import { ball } from './helpers.js';

describe('prediction rules', () => {
  it('puts runs in the right bucket at the edges', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketFor)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });

  it('gives 10 for exact, 3 for adjacent, 0 for two away', () => {
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect([pointsFor('0-5', '6-10'), pointsFor('11+', '6-10'), pointsFor('6-10', '0-5')]).toEqual([3, 3, 3]);
    expect([pointsFor('0-5', '11+'), pointsFor('11+', '0-5')]).toEqual([0, 0]);
  });

  it('opens the next over that has not started', () => {
    expect(nextOpenOver({ innings: 1, legalBalls: 0 }, undefined)).toEqual({ innings: 1, over: 1 });
    expect(nextOpenOver({ innings: 1, legalBalls: 3 }, ball({ over: 1 }))).toEqual({ innings: 1, over: 2 });
    expect(nextOpenOver({ innings: 1, legalBalls: 6 }, ball({ over: 1 }))).toEqual({ innings: 1, over: 2 });
  });

  it('treats a first-ball wide as the start of the over', () => {
    expect(nextOpenOver({ innings: 1, legalBalls: 6 }, ball({ over: 2, legal: false }))).toEqual({ innings: 1, over: 3 });
  });

  it('moves to the second innings after over 20, then closes', () => {
    expect(nextOpenOver({ innings: 1, legalBalls: 115 }, ball({ over: 20 }))).toEqual({ innings: 2, over: 1 });
    expect(nextOpenOver({ innings: 2, legalBalls: 115 }, ball({ innings: 2, over: 20 }))).toBeNull();
  });
});
