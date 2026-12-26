import { pool } from '../db/pool.js';
import type { Ball } from '../matches/types.js';
import { publishEvent } from '../realtime/events.js';
import { redis } from '../redis.js';
import { isGrounded } from './grounding.js';
import { askLlm } from './llm.js';

const LIVE_TIMEOUT_MS = 2500;
const LINES_WANTED = 40;
const MAX_WORDS = 20;

/** Used until the LLM has written lines for a situation, or when it is unavailable. */
const TEMPLATES: Record<string, string[]> = {
  dot: ['{bowler} keeps it tight and {batter} cannot score.', 'Solid defence from {batter}. No run.', '{batter} finds the fielder. Dot ball.'],
  one: ['{batter} works it away for a single.', 'Quick single taken by {batter}.', '{batter} rotates the strike off {bowler}.'],
  two: ['{batter} finds the gap and comes back for a second run.', 'Good running from {batter}. Two more.'],
  three: ['{batter} times it into the deep and they run three.'],
  four: ['FOUR! {batter} beats the field off {bowler}.', 'Cracking shot from {batter}, and it races away for four!'],
  six: ['SIX! {batter} launches {bowler} into the crowd.', 'That is huge from {batter}! Six runs.'],
  wide: ['{bowler} loses the line and it is called wide.', 'Too far across from {bowler}. Wide ball.'],
  'no-ball': ['No-ball from {bowler}. That is a free run for the batting side.'],
  bye: ['It beats {batter} and the keeper, and they sneak a bye.'],
  'leg-bye': ['Off the pads of {batter}, and they take a leg-bye.'],
  bowled: ['BOWLED! {bowler} crashes one through {batter}.', 'Timber! {batter} misses and {bowler} hits.'],
  caught: ['OUT! {batter} finds the fielder and {bowler} has the wicket.', 'Taken! {batter} has to go, and {bowler} celebrates.'],
  lbw: ['Trapped in front! {batter} is lbw to {bowler}.'],
  'run out': ['Direct hit! {batter} is run out.', 'Mix-up in the middle, and {batter} is run out.'],
};

export function situationOf(ball: Ball): string {
  if (ball.wicketKind) return ball.wicketKind;
  if (ball.extraType) return ball.extraType;
  return ({ 0: 'dot', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: 'six' } as Record<number, string>)[ball.runsBat]!;
}

export const fillLine = (line: string, ball: Ball) =>
  line.replaceAll('{batter}', ball.dismissed ?? ball.batter).replaceAll('{bowler}', ball.bowler);

// A reusable line knows only the kind of ball, so it must not claim anything about the match so far.
const UNKNOWABLE = /\d|\b(first|second|third|again|another|fifty|half-century|century|hundred|hat-trick|record|milestone|consecutive|back-to-back|captain|debut|over|start|opening|opener|spell|early|finally)\b/i;

// The data names the bowler but not the fielder, so no line may say who took a catch.
const NAMES_CATCHER = /\b(?:caught|catch|held|taken) by\b|\bcaught and bowled\b/i;

// A line must say what happened, otherwise a four can read like a dot ball.
const MUST_SAY: Record<string, RegExp> = {
  dot: /dot|no run|defen[cs]e|defend|block|leave|leaves|miss|beat|cannot|can't|nothing|tight/i,
  one: /single|one\b/i,
  two: /\btwo\b|couple|brace|pair/i,
  three: /three/i,
  four: /four|boundary|rope|fence/i,
  six: /six|maximum|crowd|stands/i,
  wide: /wide/i,
  'no-ball': /no-ball|no ball|overstep/i,
  bye: /bye/i,
  'leg-bye': /leg-bye|leg bye|pad/i,
  bowled: /bowled|stumps?|timber|castled|bails/i,
  caught: /caught|catch|taken|held/i,
  lbw: /lbw|leg before|trapped|plumb/i,
  'run out': /run out|direct hit|short of/i,
};

export function isReusableLine(line: unknown, situation: string): line is string {
  if (typeof line !== 'string' || line.split(/\s+/).length > MAX_WORDS || line.length < 10) return false;
  const placeholders = line.match(/\{[^}]*\}/g) ?? [];
  if (!MUST_SAY[situation]?.test(line) || /\b(the|a|an) \{/i.test(line)) return false;
  return placeholders.length > 0 && placeholders.every((p) => p === '{batter}' || p === '{bowler}') && !UNKNOWABLE.test(line) && !NAMES_CATCHER.test(line);
}

const LIVE_PROMPT = `You are a lively cricket commentator. You get one ball as JSON. Reply with JSON {"line": "..."}: one sentence of at most 20 words about this ball.
Use only facts in the JSON. Do not add statistics, milestones, field positions as fact, or events that are not in it. For a catch, the fielder is unknown: never say who caught it.`;

const LINES_PROMPT = `You write reusable cricket commentary. You get a situation, meaning what happened on one ball. Reply with JSON {"lines": ["...", ...]} holding 12 different lively lines of at most 16 words.
Write {batter} and {bowler} (exactly like that) in place of player names, and use at least one of them in every line. For a wicket, {batter} is the player who is out.
Every line must name what happened, for example "four" or "caught". Never put "the" before a placeholder.
You know nothing else about the match: no digits, no scores, no milestones, no "again", "another", "first" or "second". Never say who took a catch.`;

export class Commentator {
  private lines = new Map<string, string[]>();
  private recent: string[] = [];
  private writing = false;

  async load(): Promise<void> {
    const { rows } = await pool.query<{ situation: string; text: string }>('SELECT situation, text FROM commentary_lines');
    this.lines.clear();
    for (const { situation, text } of rows) if (isReusableLine(text, situation)) this.linesFor(situation).push(text);
  }

  private linesFor(situation: string): string[] {
    if (!this.lines.has(situation)) this.lines.set(situation, []);
    return this.lines.get(situation)!;
  }

  /** Called after the ball has been sent. The simulator does not wait for it. */
  async commentOn(ball: Ball): Promise<void> {
    const watched = (await viewerCount()) > 0;
    const { text, source } = await this.write(ball, watched);
    await pool.query(
      'INSERT INTO commentary (match_id, seq, text, source) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
      [ball.matchId, ball.seq, text, source],
    );
    // "ballSeq", because only ball messages carry the contract's "seq".
    await publishEvent(ball.matchId, { type: 'commentary', ballSeq: ball.seq, text, source });
    if (watched) await this.writeMoreLines(situationOf(ball));
  }

  private async write(ball: Ball, watched: boolean): Promise<{ text: string; source: 'llm' | 'template' }> {
    // The free quota covers only a few balls a day, so live calls are kept for the big moments.
    if (watched && (ball.wicket || ball.runsBat === 6)) {
      const line = await this.writeLive(ball);
      if (line) return { text: line, source: 'llm' };
    }
    const situation = situationOf(ball);
    const written = this.linesFor(situation);
    const pool = written.length > 0 ? written : TEMPLATES[situation]!;
    const fresh = pool.filter((line) => !this.recent.includes(line));
    const options = fresh.length > 0 ? fresh : pool;
    const line = options[Math.floor(Math.random() * options.length)]!;
    this.recent = [...this.recent, line].slice(-30);
    return { text: fillLine(line, ball), source: written.length > 0 ? 'llm' : 'template' };
  }

  private async writeLive(ball: Ball): Promise<string | null> {
    const facts = {
      batter: ball.batter, bowler: ball.bowler, runs: ball.runs, wicket: ball.wicket,
      howOut: ball.wicketKind, playerOut: ball.dismissed, scoreAfter: ball.scoreAfter,
    };
    const reply = (await askLlm({ task: 'commentary', system: LIVE_PROMPT, input: facts, timeoutMs: LIVE_TIMEOUT_MS })) as { line?: unknown } | null;
    const line = reply?.line;
    if (typeof line !== 'string' || line.split(/\s+/).length > MAX_WORDS || NAMES_CATCHER.test(line)) return null;
    return isGrounded(line, facts, []) ? line : null;
  }

  /** Slowly builds up lines, a dozen per call, then stops calling the LLM for that situation. */
  private async writeMoreLines(situation: string): Promise<void> {
    const have = this.linesFor(situation);
    if (this.writing || have.length >= LINES_WANTED) return;
    this.writing = true;
    try {
      const reply = (await askLlm({ task: 'commentary-lines', system: LINES_PROMPT, input: { situation }, timeoutMs: 20_000 })) as { lines?: unknown } | null;
      const lines = Array.isArray(reply?.lines) ? reply.lines.filter((line): line is string => isReusableLine(line, situation)) : [];
      for (const line of lines) {
        if (have.includes(line)) continue;
        await pool.query('INSERT INTO commentary_lines (situation, text) VALUES ($1, $2) ON CONFLICT DO NOTHING', [situation, line]);
        have.push(line);
      }
    } finally {
      this.writing = false;
    }
  }
}

/** Each API instance reports its viewers every few seconds. Old reports come from instances that are gone. */
export async function viewerCount(): Promise<number> {
  const reports = Object.values(await redis.hgetall('viewers')).map((value) => JSON.parse(value) as { count: number; at: number });
  return reports.filter((report) => Date.now() - report.at < 15_000).reduce((sum, report) => sum + report.count, 0);
}
