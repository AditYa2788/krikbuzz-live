import express, { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { transcribe } from '../ai/speech.js';
import { latestSummaries } from '../ai/summary.js';
import { HttpError } from '../http/errors.js';
import { loadMatch } from '../matches/routes.js';
import { answerQuestion } from './service.js';
import { playersOf } from './tools.js';

const body = z.object({ question: z.string().trim().min(1).max(300) });

// Asking needs no login, so the limit is per IP address. It protects the AI quota.
const askLimiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
  message: { error: 'RATE_LIMITED', message: 'Too many questions. Please wait a minute.' },
});

export const askRoutes = Router();

askRoutes.post('/:id/ask', askLimiter, loadMatch, async (req, res) => {
  const input = body.safeParse(req.body);
  if (!input.success) throw new HttpError(400, 'INVALID_QUESTION', 'A question must have 1 to 300 characters.');
  res.json(await answerQuestion(res.locals.match, input.data.question));
});

// Only turns speech into text. The app then asks it like a typed question, so the same checks apply.
// The recording is not stored.
const recording = express.raw({ type: 'audio/*', limit: '1mb' });
askRoutes.post('/:id/ask/voice', askLimiter, recording, loadMatch, async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'INVALID_AUDIO', 'Send a short audio recording.');
  const question = await transcribe(req.body, req.headers['content-type'] ?? '', playersOf(res.locals.match.cycle));
  if (question === null) throw new HttpError(503, 'VOICE_UNAVAILABLE', 'Voice is not available right now. Please type your question.');
  res.json({ question: question.slice(0, 300) });
});

askRoutes.get('/:id/summaries', loadMatch, async (_req, res) => {
  res.json({ summaries: await latestSummaries(res.locals.match.id) });
});
