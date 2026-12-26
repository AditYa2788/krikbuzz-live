export type ExtraType = 'wide' | 'no-ball' | 'bye' | 'leg-bye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run out';

/** One delivery. `over` is 1-based; `ballInOver` is 1 to 6. A wide or no-ball does not use up its number. */
export interface Delivery {
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: ExtraType | null;
  wicket: boolean;
  wicketKind: WicketKind | null;
  dismissed: string | null;
}

export interface Ball extends Delivery {
  type: 'ball';
  matchId: string;
  seq: number;
  /** Total runs from this ball: off the bat plus extras. */
  runs: number;
  /** Scorecard style, for example "0.3". */
  display: string;
  scoreAfter: { runs: number; wickets: number; overs: string };
  createdAt: string;
  /** Written a moment after the ball, so it is null on the live message. */
  commentary: string | null;
}

/** Six legal balls make an over: 9 legal balls is "1.3". */
export const formatOvers = (legalBalls: number): string => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
