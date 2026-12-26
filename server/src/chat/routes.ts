import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { pool } from '../db/pool.js';
import { HttpError } from '../http/errors.js';
import { loadMatch } from '../matches/routes.js';
import { publishEvent } from '../realtime/events.js';
import { redis } from '../redis.js';
import { failsWordList, passesAi } from './moderation.js';
import { takeChatSlot } from './rateLimit.js';

interface ChatMessage { id: number; userId: string; name: string; text: string; createdAt: Date }
const body = z.object({ text: z.string().trim().min(1).max(280) });

export const chatRoutes = Router();

chatRoutes.get('/:id/chat', loadMatch, async (_req, res) => {
  const { rows } = await pool.query<ChatMessage>(
    `SELECT c.id, c.user_id AS "userId", u.name, c.text, c.created_at AS "createdAt"
     FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`,
    [res.locals.match.id],
  );
  res.json({ messages: rows.reverse() });
});

chatRoutes.post('/:id/chat', requireAuth, loadMatch, async (req, res) => {
  const input = body.safeParse(req.body);
  if (!input.success) throw new HttpError(400, 'INVALID_MESSAGE', 'A message must have 1 to 280 characters.');
  const user = req.user!;
  const matchId = res.locals.match.id;

  const blocked = () => new HttpError(422, 'MESSAGE_BLOCKED', 'This message breaks the chat rules, so it was not sent.');
  // The word list is instant and free, so it comes first. A message it blocks does not use up one of the five.
  if (failsWordList(input.data.text)) throw blocked();
  // The limit comes before the AI check, so a spammer cannot use up our AI quota.
  const waitMs = await takeChatSlot(redis, user.id);
  if (waitMs > 0) {
    res.set('Retry-After', String(Math.ceil(waitMs / 1000)));
    throw new HttpError(429, 'RATE_LIMITED', 'You can send 5 messages every 10 seconds.');
  }
  if (!(await passesAi(input.data.text))) throw blocked();
  const { rows } = await pool.query<Pick<ChatMessage, 'id' | 'createdAt'>>(
    'INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3) RETURNING id, created_at AS "createdAt"',
    [matchId, user.id, input.data.text],
  );
  const message: ChatMessage = { ...rows[0]!, userId: user.id, name: user.name, text: input.data.text };
  await publishEvent(matchId, { type: 'chat', message });
  res.status(201).json({ message });
});
