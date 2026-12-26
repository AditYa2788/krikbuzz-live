import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError } from '../http/errors.js';
import { login, signup } from './service.js';

const email = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address');
// bcrypt only reads the first 72 bytes, so longer passwords are refused.
const password = z.string().min(6).refine((value) => Buffer.byteLength(value) <= 72, 'Too long');
const signupBody = z.object({ email, password, name: z.string().trim().min(1).max(60) });
const loginBody = z.object({ email, password: z.string().min(1) });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  throw new HttpError(400, 'INVALID_INPUT', `${issue.path.join('.') || 'body'}: ${issue.message}`);
}

// Only failed logins count, per IP and email, so guessing is slow but normal use is not.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? '')}|${String(req.body?.email).toLowerCase()}`,
  message: { error: 'TOO_MANY_ATTEMPTS', message: 'Too many failed logins. Try again in 15 minutes.' },
});

export const authRoutes = Router();

authRoutes.post('/signup', async (req, res) => {
  const body = parse(signupBody, req.body);
  res.status(201).json(await signup(body.email, body.password, body.name));
});

authRoutes.post('/login', loginLimiter, async (req, res) => {
  const body = parse(loginBody, req.body);
  res.json(await login(body.email, body.password));
});
