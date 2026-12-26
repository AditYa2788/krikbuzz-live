import { Redis } from 'ioredis';
import { config } from './config.js';

/** A connection in subscribe or blocking mode cannot run other commands, so those callers make their own. */
export function createRedis(): Redis {
  const client = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  client.on('error', (err) => console.error('redis:', err.message));
  return client;
}

export const redis = createRedis();
