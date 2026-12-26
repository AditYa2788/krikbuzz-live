import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

export const MAX_MESSAGES = 5;
export const WINDOW_MS = 10_000;

// Sliding window: a sorted set holds the time of each recent message. A fixed window would allow
// 10 messages in a moment around its boundary. One script makes "count, then add" a single step,
// so parallel requests to api1 and api2 cannot both take the last place.
const SCRIPT = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('zremrangebyscore', KEYS[1], '-inf', now - window)
if redis.call('zcard', KEYS[1]) >= tonumber(ARGV[3]) then
  local oldest = redis.call('zrange', KEYS[1], 0, 0, 'withscores')
  return tonumber(oldest[2]) + window - now
end
redis.call('zadd', KEYS[1], now, ARGV[4])
redis.call('pexpire', KEYS[1], window)
return 0`;

/** Returns 0 when the message may be sent, otherwise how many ms to wait. */
export async function takeChatSlot(redis: Redis, userId: string, now = Date.now()): Promise<number> {
  return Number(await redis.eval(SCRIPT, 1, `chat-rate:${userId}`, now, WINDOW_MS, MAX_MESSAGES, randomUUID()));
}
