import { runRate, type BatterLine, type Scoreboard } from '../matches/scoreboard.js';
import type { Ball } from '../matches/types.js';
import { applyBall, bowlerFor, startMatch, type MatchState } from '../simulator/engine.js';
import { fixtureFor } from '../simulator/fixtures.js';

/**
 * The only questions the data can answer. The LLM picks a tool by name. It never writes SQL
 * and never sees raw data. Each tool returns facts, plus an answer that needs no LLM.
 */
export interface ToolResult { facts: Record<string, unknown>; answer: string; mustMention: string[] }
export interface Plan { tool: string; player?: string; over?: number; innings?: number }
interface Context { board: Scoreboard; balls: Ball[]; plan: Plan }

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const result = (answer: string, facts: Record<string, unknown>, ...mustMention: (string | number)[]): ToolResult =>
  ({ answer, facts, mustMention: mustMention.map(String) });

/** Runs per 100 balls. */
const strikeRate = ({ runs, balls }: BatterLine) => (balls === 0 ? 0 : Math.round((runs * 10_000) / balls) / 100);
const batters = (board: Scoreboard) => board.inningsCards.flatMap((card) => card.batters.map((b) => ({ ...b, team: card.battingTeam })));
const bowlers = (board: Scoreboard) => board.inningsCards.flatMap((card) => card.bowlers.map((b) => ({ ...b, team: card.bowlingTeam })));

export function playersOf(cycle: number): string[] {
  const fixture = fixtureFor(cycle);
  return [...fixture.battingFirst.players, ...fixture.battingSecond.players];
}

/** Finds a player by full name or by any part of it: "kohli" or "Virat". */
export function findPlayer(cycle: number, text: string | undefined): string | null {
  const words: string[] = (text ?? '').toLowerCase().match(/\p{L}+/gu) ?? [];
  const matches = playersOf(cycle).filter((player) => player.toLowerCase().split(' ').some((part) => words.includes(part)));
  const exact = matches.find((player) => (text ?? '').toLowerCase().includes(player.toLowerCase()));
  return exact ?? (matches.length === 1 ? matches[0]! : null);
}

function overResult(balls: Ball[], innings: number, over: number): ToolResult | null {
  const inOver = balls.filter((ball) => ball.innings === innings && ball.over === over);
  if (inOver.length === 0) return null;
  const runs = inOver.reduce((sum, ball) => sum + ball.runs, 0);
  const wickets = inOver.filter((ball) => ball.wicket).length;
  const facts = { innings, over, runs, wickets, bowler: inOver[0]!.bowler, legalBallsBowled: inOver.filter((b) => b.legal).length };
  return result(`Over ${over} of innings ${innings}, bowled by ${facts.bowler}, went for ${plural(runs, 'run')} with ${plural(wickets, 'wicket')}.`, facts, runs);
}

function mostHits(board: Scoreboard, kind: 'fours' | 'sixes'): ToolResult {
  const top = batters(board).sort((a, b) => b[kind] - a[kind] || b.runs - a.runs)[0] as (BatterLine & { team: string }) | undefined;
  if (!top || top[kind] === 0) return result(`Nobody has hit any ${kind} yet in this match.`, { [kind]: 0 });
  const word = kind === 'fours' ? 'four' : 'six';
  return result(`${top.name} (${top.team}) has hit the most ${kind}, with ${top[kind]} ${top[kind] === 1 ? word : kind}.`,
    { mostBy: top.name, team: top.team, [kind]: top[kind] }, top.name, top[kind]);
}

export const TOOLS: Record<string, (context: Context) => ToolResult | null> = {
  top_scorer: ({ board }) => {
    const ranked = batters(board).sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    const top = ranked[0];
    if (!top || top.runs === 0) return result('Nobody has scored a run yet in this match.', { topScorer: null });
    return result(`${top.name} (${top.team}) is the top scorer with ${plural(top.runs, 'run')} off ${plural(top.balls, 'ball')}.`,
      { topScorer: top.name, team: top.team, runs: top.runs, balls: top.balls, fours: top.fours, sixes: top.sixes }, top.name, top.runs);
  },
  top_wicket_taker: ({ board }) => {
    const top = bowlers(board).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    if (!top || top.wickets === 0) return result('No bowler has taken a wicket yet in this match.', { topWicketTaker: null });
    return result(`${top.name} (${top.team}) leads the bowling with ${plural(top.wickets, 'wicket')} for ${plural(top.runs, 'run')} in ${top.overs} overs.`,
      { topWicketTaker: top.name, team: top.team, wickets: top.wickets, runsConceded: top.runs, overs: top.overs }, top.name, top.wickets);
  },
  current_score: ({ board }) => {
    const { battingTeam, runs, wickets, overs } = board.current;
    return result(`${battingTeam} are ${runs}/${wickets} after ${overs} overs.${board.target ? ` The target is ${board.target}.` : ''}`,
      { battingTeam, runs, wickets, overs, innings: board.innings, target: board.target ?? 'set when the first innings ends', ballsLeft: board.ballsLeft });
  },
  innings_score: ({ board, plan }) => {
    const card = board.inningsCards[(plan.innings ?? 1) - 1];
    if (!card) return result('The second innings has not started yet.', { secondInnings: 'not started' });
    return result(`${card.battingTeam} ${card.complete ? 'made' : 'are'} ${card.runs}/${card.wickets} ${card.complete ? 'in' : 'after'} ${card.overs} overs in innings ${card.innings}.`,
      { battingTeam: card.battingTeam, runs: card.runs, wickets: card.wickets, overs: card.overs, innings: card.innings }, card.runs);
  },
  teams: ({ board }) => {
    const { battingTeam: first, bowlingTeam: second } = board.inningsCards[0]!;
    return result(`${first} are playing ${second}. ${first} batted first.`, { battedFirst: first, battedSecond: second, battingNow: board.current.battingTeam });
  },
  now_playing: ({ board, balls }) => {
    if (board.finished) return result(`The match is over: ${board.result}.`, { result: board.result });
    const state = balls.reduce<MatchState>(applyBall, startMatch(board.cycle));
    const bowler = bowlerFor(state);
    return result(`${state.striker} and ${state.nonStriker} are batting for ${board.current.battingTeam}, and ${bowler} is bowling.`,
      { battingTeam: board.current.battingTeam, onStrike: state.striker, otherBatter: state.nonStriker, bowler });
  },
  last_wicket: ({ balls }) => {
    const ball = balls.findLast((b) => b.wicket);
    if (!ball) return result('No wicket has fallen yet in this match.', { wickets: 0 });
    const how = ball.wicketKind === 'run out' ? 'was run out' : `was out ${ball.wicketKind}, bowler ${ball.bowler}`;
    return result(`${ball.dismissed} was the last to get out. ${ball.dismissed} ${how}, in over ${ball.over} of innings ${ball.innings}.`,
      { playerOut: ball.dismissed, howOut: ball.wicketKind, bowler: ball.bowler, over: ball.over, innings: ball.innings }, ball.dismissed!);
  },
  most_fours: ({ board }) => mostHits(board, 'fours'),
  most_sixes: ({ board }) => mostHits(board, 'sixes'),
  best_economy: ({ board }) => {
    const [best] = bowlers(board).filter((b) => b.legalBalls >= 6)
      .map((b) => ({ ...b, economy: runRate(b.runs, b.legalBalls) })).sort((a, b) => a.economy - b.economy);
    if (!best) return result('No bowler has finished an over yet.', { bestEconomy: null });
    return result(`${best.name} (${best.team}) is the most economical, giving ${best.economy} runs an over in ${best.overs} overs.`,
      { mostEconomical: best.name, team: best.team, economy: best.economy, overs: best.overs }, best.name);
  },
  dot_balls: ({ board, balls }) => {
    const dots = balls.filter((ball) => ball.innings === board.innings && ball.legal && ball.runs === 0).length;
    return result(`There have been ${plural(dots, 'dot ball')} in this innings.`, { dotBalls: dots, innings: board.innings }, dots);
  },
  run_rate: ({ board }) => result(`${board.current.battingTeam} are scoring at ${board.current.runRate} runs an over.`,
    { battingTeam: board.current.battingTeam, runRate: board.current.runRate, overs: board.current.overs }, board.current.runRate),
  required_rate: ({ board }) => {
    if (board.target === null) return result('There is no required rate yet, because this is the first innings.', { innings: board.innings, target: null });
    if (board.finished) return result(`The match is over: ${board.result}.`, { result: board.result });
    return result(`${board.current.battingTeam} need ${plural(board.runsNeeded!, 'run')} from ${plural(board.ballsLeft, 'ball')}, at ${board.requiredRate} an over.`,
      { battingTeam: board.current.battingTeam, target: board.target, runsNeeded: board.runsNeeded, ballsLeft: board.ballsLeft, requiredRate: board.requiredRate });
  },
  player_stats: ({ board, plan }) => {
    const name = findPlayer(board.cycle, plan.player);
    if (!name) return null;
    const bat = batters(board).find((b) => b.name === name);
    const bowl = bowlers(board).find((b) => b.name === name);
    if (!bat && !bowl) return result(`${name} has not batted or bowled yet in this match.`, { player: name, status: 'has not batted or bowled yet in this match' }, name);
    const parts = [
      bat && `has ${plural(bat.runs, 'run')} off ${plural(bat.balls, 'ball')} (strike rate ${strikeRate(bat)}), with ${plural(bat.fours, 'four')} and ${bat.sixes} ${bat.sixes === 1 ? 'six' : 'sixes'} (${bat.out ? 'out' : 'not out'})`,
      bowl && `has bowled ${bowl.overs} overs for ${plural(bowl.runs, 'run')} and ${plural(bowl.wickets, 'wicket')}`,
    ].filter(Boolean);
    return result(`${name} ${parts.join(', and ')}.`, {
      player: name,
      batting: bat ? { runs: bat.runs, balls: bat.balls, fours: bat.fours, sixes: bat.sixes, strikeRate: strikeRate(bat), out: bat.out } : null,
      bowling: bowl ? { overs: bowl.overs, runsConceded: bowl.runs, wickets: bowl.wickets, economy: runRate(bowl.runs, bowl.legalBalls) } : null,
    }, name);
  },
  last_over: ({ balls }) => {
    const last = balls.at(-1);
    if (!last) return null;
    const { innings, over } = last;
    const complete = balls.filter((b) => b.innings === innings && b.over === over && b.legal).length === 6;
    // "Last over" means the last finished one. In over 1 there is only the current one.
    return overResult(balls, innings, complete || over === 1 ? over : over - 1);
  },
  over_summary: ({ board, balls, plan }) => (plan.over ? overResult(balls, plan.innings ?? board.innings, plan.over) : null),
  boundaries_count: ({ board }) => {
    const { battingTeam, batters: lines } = board.current;
    const fours = lines.reduce((sum, b) => sum + b.fours, 0);
    const sixes = lines.reduce((sum, b) => sum + b.sixes, 0);
    return result(`${battingTeam} have hit ${plural(fours, 'four')} and ${sixes} ${sixes === 1 ? 'six' : 'sixes'} in this innings.`,
      { battingTeam, fours, sixes, totalBoundaries: fours + sixes });
  },
  extras_count: ({ board }) => result(`${board.current.bowlingTeam} have given away ${plural(board.current.extras, 'extra')} in this innings.`,
    { bowlingTeam: board.current.bowlingTeam, extras: board.current.extras }, board.current.extras),
  partnership: ({ board, balls }) => {
    const innings = balls.filter((ball) => ball.innings === board.innings);
    const since = innings.slice(innings.findLastIndex((ball) => ball.wicket) + 1);
    const last = since.at(-1);
    if (!last) return result('A new partnership is just starting.', { partnershipRuns: 0 });
    const runs = since.reduce((sum, ball) => sum + ball.runs, 0);
    const legal = since.filter((ball) => ball.legal).length;
    return result(`${last.batter} and ${last.nonStriker} have added ${plural(runs, 'run')} off ${plural(legal, 'ball')} together.`,
      { batters: [last.batter, last.nonStriker], partnershipRuns: runs, balls: legal }, runs);
  },
  match_result: ({ board }) => board.finished
    ? result(`${board.result}.`, { result: board.result }, board.result!)
    : result(`The match is still going on. ${board.current.battingTeam} are ${board.current.runs}/${board.current.wickets} after ${board.current.overs} overs.`,
      { finished: false, battingTeam: board.current.battingTeam, runs: board.current.runs, wickets: board.current.wickets, overs: board.current.overs }),
};
