import type { Delivery } from '../src/matches/types.js';

export const ball = (over: Partial<Delivery> = {}): Delivery => ({
  cycle: 1, innings: 1, over: 1, ballInOver: 1, legal: true,
  batter: 'A', nonStriker: 'B', bowler: 'X', runsBat: 0, extras: 0, extraType: null,
  wicket: false, wicketKind: null, dismissed: null, ...over,
});
export const wicket = (over: Partial<Delivery> = {}) => ball({ wicket: true, wicketKind: 'bowled', dismissed: 'A', ...over });
export const times = (count: number, make: () => Delivery) => Array.from({ length: count }, make);
