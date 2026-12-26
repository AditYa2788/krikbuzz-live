import { redis } from '../redis.js';

const channel = (matchId: string) => `match:${matchId}:events`;
export const CHANNEL_PATTERN = channel('*');
export const matchIdFrom = (name: string) => name.slice('match:'.length, -':events'.length);

/**
 * Everything live goes through Redis, so clients on api1 and api2 see the same thing.
 * Only `ball` events have a top-level `seq`.
 */
export async function publishEvent(matchId: string, event: { type: string; [key: string]: unknown }): Promise<void> {
  await redis.publish(channel(matchId), JSON.stringify(event));
}
