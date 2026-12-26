import type { Delivery } from '../matches/types.js';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];
export const OVERS_PER_INNINGS = 20;

export interface OverRef { innings: number; over: number }

export function bucketFor(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  return runs <= 10 ? '6-10' : '11+';
}

/** 10 for the right bucket, 3 for the one next to it (on either side), otherwise 0. */
export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

/**
 * The next over that fans can still predict, or null when there is none.
 * An over starts with its first ball, even if that ball is a wide.
 */
export function nextOpenOver(position: { innings: number; legalBalls: number }, lastBall: Delivery | undefined): OverRef | null {
  const { innings, legalBalls } = position;
  const current = Math.floor(legalBalls / 6) + 1;
  const started = lastBall?.innings === innings && lastBall.over === current;
  const over = started ? current + 1 : current;
  if (over <= OVERS_PER_INNINGS) return { innings, over };
  return innings === 1 ? { innings: 2, over: 1 } : null;
}
