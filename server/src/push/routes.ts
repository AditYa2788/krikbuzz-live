import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { HttpError } from '../http/errors.js';
import { isPushEndpoint, pushEnabled, subscribe, unsubscribe } from './service.js';

const subscription = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export const pushRoutes = Router();
pushRoutes.use(rateLimit({ windowMs: 60_000, limit: 20 }));

pushRoutes.get('/key', (_req, res) => {
  if (!pushEnabled) throw new HttpError(503, 'PUSH_DISABLED', 'Notifications are not set up on this server.');
  res.json({ key: config.VAPID_PUBLIC_KEY });
});

pushRoutes.post('/subscribe', async (req, res) => {
  const input = subscription.safeParse(req.body);
  if (!input.success) throw new HttpError(400, 'INVALID_SUBSCRIPTION', 'This is not a valid push subscription.');
  await subscribe(input.data.endpoint, input.data.keys);
  res.status(201).json({ ok: true });
});

pushRoutes.post('/unsubscribe', async (req, res) => {
  if (typeof req.body?.endpoint === 'string') await unsubscribe(req.body.endpoint);
  res.json({ ok: true });
});
