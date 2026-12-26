import { Router, type RequestHandler } from 'express';
import { requireAdmin, requireAuth } from '../auth/middleware.js';
import { HttpError } from '../http/errors.js';
import { parseSince } from '../realtime/server.js';
import { commandSchema, sendCommand } from '../simulator/commands.js';
import { ballsInCycle, ballsSince, findMatch, lastSeq, listMatches, MAX_BALLS_PER_PAGE, replayFrom, type Match } from './repository.js';
import { computeScoreboard } from './scoreboard.js';

declare global {
  namespace Express {
    interface Locals { match: Match }
  }
}

/** Every /:id route needs a real match, so the 404 lives in one place. */
export const loadMatch: RequestHandler<{ id: string }> = async (req, res, next) => {
  const match = await findMatch(req.params.id);
  if (!match) throw new HttpError(404, 'MATCH_NOT_FOUND', 'No such match.');
  res.locals.match = match;
  next();
};

async function withScore(match: Match) {
  const [balls, seq] = await Promise.all([ballsInCycle(match.id, match.cycle), lastSeq(match.id)]);
  return { ...match, lastSeq: seq, score: computeScoreboard(match.cycle, balls) };
}

export const matchRoutes = Router();

matchRoutes.get('/', async (_req, res) => {
  res.json({ matches: await Promise.all((await listMatches()).map(withScore)) });
});

matchRoutes.get('/:id', loadMatch, async (_req, res) => {
  res.json({ match: await withScore(res.locals.match) });
});

matchRoutes.get('/:id/balls', loadMatch, async (req, res) => {
  const raw = req.query.since;
  const since = typeof raw === 'string' || raw === undefined ? parseSince(raw ?? null) : undefined;
  if (since === undefined) throw new HttpError(400, 'INVALID_SINCE', 'since must be a whole number.');
  const { id } = res.locals.match;
  const from = replayFrom(since ?? 0, await lastSeq(id));
  // Ask for one extra row: if it exists, there is another page.
  const balls = await ballsSince(id, from, MAX_BALLS_PER_PAGE + 1);
  const hasMore = balls.length > MAX_BALLS_PER_PAGE;
  res.json({ balls: hasMore ? balls.slice(0, -1) : balls, hasMore });
});

matchRoutes.post('/:id/simulate', requireAuth, requireAdmin, loadMatch, async (req, res) => {
  const body = req.body?.action === undefined ? { action: 'ball' } : req.body;
  const command = commandSchema.safeParse(body);
  if (!command.success) {
    throw new HttpError(422, 'INVALID_ACTION', 'action must be ball, wicket, pause, resume, reset-cycle, or speed with ms.');
  }
  const result = await sendCommand(res.locals.match.id, command.data);
  res.json({ ok: true, action: command.data.action, ...(result as object) });
});
