export interface Ball {
  type: 'ball'; seq: number; cycle: number; innings: number; over: number; display: string; legal: boolean;
  batter: string; bowler: string; runs: number; runsBat: number; extras: number; extraType: string | null;
  wicket: boolean; wicketKind: string | null; dismissed: string | null;
  scoreAfter: { runs: number; wickets: number; overs: string }; commentary: string | null;
}
export interface BatterLine { name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }
export interface BowlerLine { name: string; overs: string; runs: number; wickets: number }
export interface InningsCard {
  innings: number; battingTeam: string; bowlingTeam: string; runs: number; wickets: number; legalBalls: number;
  overs: string; runRate: number; extras: number; batters: BatterLine[]; bowlers: BowlerLine[];
}
export interface OverRef { innings: number; over: number }
export interface Score {
  title: string; cycle: number; innings: number; current: InningsCard; inningsCards: InningsCard[];
  target: number | null; runsNeeded: number | null; ballsLeft: number; requiredRate: number | null;
  finished: boolean; result: string | null; striker: string; nonStriker: string; openOver: OverRef | null;
}
export type Bucket = '0-5' | '6-10' | '11+';
export interface Prediction extends OverRef { id: string; cycle: number; bucket: Bucket; points: number | null }
export interface OverResult extends OverRef { cycle: number; runs: number; bucket: Bucket }
export interface LeaderboardRow { rank: number; userId: string; name: string; points: number }
export interface ChatMessage { id: number; userId: string; name: string; text: string; createdAt: string }
export interface Summary { cycle: number; innings: number; battingTeam: string; summary: string; highlights: string[] }
export interface User { id: string; name: string; email: string; role: 'fan' | 'admin' }
export interface Session { token: string; user: User }
