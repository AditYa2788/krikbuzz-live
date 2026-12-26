import { z } from 'zod';

// Fail at startup, not on the first request, when a setting is missing.
const schema = z.object({
  PORT: z.coerce.number().default(3000),
  INSTANCE_NAME: z.string().default('api-local'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32),
  GROQ_API_KEY: z.string().default(''),
  GEMINI_API_KEY: z.string().default(''),
  PUBLIC_URL: z.string().default('https://localhost'),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
});

export const config = schema.parse(process.env);
