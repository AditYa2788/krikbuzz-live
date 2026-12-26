import { pool } from '../db/pool.js';
import type { InningsCard } from '../matches/scoreboard.js';
import type { Ball } from '../matches/types.js';
import { publishEvent } from '../realtime/events.js';
import { fixtureFor } from '../simulator/fixtures.js';
import { isGrounded } from './grounding.js';
import { askLlm } from './llm.js';

export interface InningsSummary { summary: string; highlights: string[]; source: 'llm' | 'template' }

export function inningsFacts(card: InningsCard, balls: Ball[], result: string | null) {
  const runsByOver = new Map<number, number>();
  for (const ball of balls) runsByOver.set(ball.over, (runsByOver.get(ball.over) ?? 0) + ball.runs);
  const [over, runs] = [...runsByOver].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const topScorer = [...card.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bestBowler = [...card.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return {
    battingTeam: card.battingTeam, bowlingTeam: card.bowlingTeam,
    runs: card.runs, wickets: card.wickets, overs: card.overs, runRate: card.runRate, extras: card.extras,
    fours: card.batters.reduce((sum, b) => sum + b.fours, 0),
    sixes: card.batters.reduce((sum, b) => sum + b.sixes, 0),
    topScorer: topScorer && { name: topScorer.name, runs: topScorer.runs, balls: topScorer.balls },
    bestBowler: bestBowler && { name: bestBowler.name, wickets: bestBowler.wickets, runsConceded: bestBowler.runs },
    biggestOver: { over, runs },
    result,
  };
}
type Facts = ReturnType<typeof inningsFacts>;

function templateSummary(facts: Facts): InningsSummary {
  const { topScorer, bestBowler, biggestOver } = facts;
  return {
    source: 'template',
    summary: `${facts.battingTeam} made ${facts.runs}/${facts.wickets} in ${facts.overs} overs at ${facts.runRate} an over.${facts.result ? ` ${facts.result}.` : ''}`,
    highlights: [
      `${topScorer?.name} top-scored with ${topScorer?.runs} off ${topScorer?.balls} balls.`,
      `${bestBowler?.name} led the bowling with ${bestBowler?.wickets} for ${bestBowler?.runsConceded}.`,
      `Over ${biggestOver.over} was the biggest, with ${biggestOver.runs} runs.`,
    ],
  };
}

const PROMPT = `You write cricket innings summaries. You get the facts of one innings as JSON. Reply with JSON {"summary": "...", "highlights": ["...", "...", "..."]}: a 2-sentence summary and exactly 3 short highlights.
Use only numbers and names from the facts, copied exactly. Do not calculate new numbers. If result is null, the match is not over.`;

export async function summariseInnings(matchId: string, cycle: number, card: InningsCard, balls: Ball[], result: string | null): Promise<void> {
  const facts = inningsFacts(card, balls, result);
  const players = [fixtureFor(cycle).battingFirst, fixtureFor(cycle).battingSecond].flatMap((team) => team.players);
  let summary = templateSummary(facts);
  // About 290 innings end each day, so this fits the free quota even when nobody is watching.
  const reply = (await askLlm({ task: 'summary', system: PROMPT, input: facts, timeoutMs: 15_000 })) as Partial<InningsSummary> | null;
  const { summary: text, highlights } = reply ?? {};
  if (!reply) console.warn('summary: no reply from the LLM');
  const valid = typeof text === 'string' && Array.isArray(highlights) && highlights.length === 3 && highlights.every((h) => typeof h === 'string');
  if (valid && isGrounded([text, ...highlights].join(' '), facts, players)) summary = { summary: text, highlights, source: 'llm' };
  else if (reply) console.warn('summary: rejected', JSON.stringify(reply).slice(0, 500));
  await pool.query(
    'INSERT INTO innings_summaries (match_id, cycle, innings, summary) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
    [matchId, cycle, card.innings, JSON.stringify(summary)],
  );
  await publishEvent(matchId, { type: 'innings_summary', cycle, innings: card.innings, battingTeam: card.battingTeam, ...summary });
}

export async function latestSummaries(matchId: string) {
  const { rows } = await pool.query<{ cycle: number; innings: number; summary: InningsSummary }>(
    'SELECT cycle, innings, summary FROM innings_summaries WHERE match_id = $1 ORDER BY cycle DESC, innings DESC LIMIT 2',
    [matchId],
  );
  return rows.map(({ cycle, innings, summary }) => {
    const fixture = fixtureFor(cycle);
    return { cycle, innings, battingTeam: (innings === 1 ? fixture.battingFirst : fixture.battingSecond).name, ...summary };
  });
}
