import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { HttpError } from '../http/errors.js';
import { loadMatch } from '../matches/routes.js';
import { publishEvent } from '../realtime/events.js';
import { BUCKETS, OVERS_PER_INNINGS } from './rules.js';
import { leaderboard, myPredictions, predict } from './service.js';

const body = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(OVERS_PER_INNINGS),
  bucket: z.enum(BUCKETS),
});

export const predictionRoutes = Router();

predictionRoutes.post('/:id/predictions', requireAuth, loadMatch, async (req, res) => {
  const pick = body.safeParse(req.body);
  if (!pick.success) {
    const field = pick.error.issues[0]!.path.join('.') || 'body';
    throw new HttpError(422, 'INVALID_PREDICTION', `Invalid ${field}. Send innings 1-2, over 1-20 and bucket 0-5, 6-10 or 11+.`);
  }
  const prediction = await predict(res.locals.match.id, req.user!.id, pick.data);
  res.status(201).json({ prediction });
});

predictionRoutes.get('/:id/predictions/me', requireAuth, loadMatch, async (req, res) => {
  res.json({ predictions: await myPredictions(res.locals.match.id, req.user!.id) });
});

predictionRoutes.get('/:id/leaderboard', loadMatch, async (_req, res) => {
  res.json({ leaderboard: await leaderboard(res.locals.match.id) });
});

/** Goes to every fan after every over, so it is kept short. GET /leaderboard has the longer list. */
export async function broadcastLeaderboard(matchId: string): Promise<void> {
  await publishEvent(matchId, { type: 'leaderboard', leaderboard: await leaderboard(matchId, 100) });
}
