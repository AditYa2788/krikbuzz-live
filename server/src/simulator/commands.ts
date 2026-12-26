import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { HttpError } from '../http/errors.js';
import { createRedis, redis } from '../redis.js';

export const commandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ball') }),
  z.object({ action: z.literal('wicket') }),
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('reset-cycle') }),
  z.object({ action: z.literal('speed'), ms: z.number() }),
]);
export type Command = z.infer<typeof commandSchema>;
export interface QueuedCommand { id: string; sentAt: number; command: Command }

export const commandQueue = (matchId: string) => `sim:${matchId}:commands`;
export const replyKey = (id: string) => `sim:reply:${id}`;
export const COMMAND_TTL_MS = 4000;

/** The simulator is the only writer of balls, so the API asks it to act and waits for the reply. */
export async function sendCommand(matchId: string, command: Command): Promise<unknown> {
  const queued: QueuedCommand = { id: randomUUID(), sentAt: Date.now(), command };
  const blocking = createRedis();
  try {
    await redis.lpush(commandQueue(matchId), JSON.stringify(queued));
    const reply = await blocking.blpop(replyKey(queued.id), COMMAND_TTL_MS / 1000);
    if (!reply) throw new HttpError(503, 'SIMULATOR_BUSY', 'The simulator did not answer. Try again.');
    return JSON.parse(reply[1]);
  } finally {
    blocking.disconnect();
  }
}
