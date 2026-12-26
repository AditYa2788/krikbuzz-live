import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { latestSummaries } from '../ai/summary.js';
import { HttpError } from '../http/errors.js';
import { loadMatch } from '../matches/routes.js';
import { answerQuestion } from './service.js';

const body = z.object({ question: z.string().trim().min(1).max(300) });

// Asking needs no login, so the limit is per IP address. It protects the AI quota.
const askLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
  message: { error: 'RATE_LIMITED', message: 'Too many questions. Please wait a minute.' },
});

export const askRoutes = Router();

askRoutes.post('/:id/ask', askLimiter, loadMatch, async (req, res) => {
  const input = body.safeParse(req.body);
  if (!input.success) throw new HttpError(400, 'INVALID_QUESTION', 'A question must have 1 to 300 characters.');
  res.json(await answerQuestion(res.locals.match, input.data.question));
});

askRoutes.get('/:id/summaries', loadMatch, async (_req, res) => {
  res.json({ summaries: await latestSummaries(res.locals.match.id) });
});
