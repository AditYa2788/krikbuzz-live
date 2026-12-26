import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { config } from '../config.js';
import { ballsSince, findMatch, lastSeq, replayFrom } from '../matches/repository.js';
import { createRedis, redis } from '../redis.js';
import { CHANNEL_PATTERN, matchIdFrom } from './events.js';
import { Hub } from './hub.js';

const PING_MS = 25_000;
const COUNT_MS = 5_000;

/** null = not given (live only), undefined = not a valid seq. A negative number means the same as 0: nothing seen yet. */
export function parseSince(value: string | null): number | null | undefined {
  if (value === null || value === '') return null;
  const since = Number(value);
  return Number.isSafeInteger(since) ? Math.max(0, since) : undefined;
}

function reject(socket: WebSocket, error: string, message: string): void {
  socket.send(JSON.stringify({ type: 'error', error, message }));
  socket.close(1008, error);
}

export async function attachWebSockets(server: Server): Promise<Hub> {
  const hub = new Hub(ballsSince);
  const subscriber = createRedis();
  subscriber.on('pmessage', (_pattern, name, text) => void hub.publish(matchIdFrom(name), text));
  await subscriber.psubscribe(CHANNEL_PATTERN);

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', async (socket, request) => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    socket.on('error', () => socket.terminate());
    try {
      const query = new URL(request.url ?? '', 'http://localhost').searchParams;
      const matchId = query.get('matchId') ?? 'demo';
      const since = parseSince(query.get('since'));
      if (since === undefined) return reject(socket, 'INVALID_SINCE', 'since must be a whole number.');
      if (!(await findMatch(matchId))) return reject(socket, 'MATCH_NOT_FOUND', 'No such match.');
      const latest = await lastSeq(matchId);
      // Read the clock last: clients use serverTime to estimate their clock difference.
      socket.send(JSON.stringify({
        type: 'hello', instance: config.INSTANCE_NAME, lastSeq: latest, serverTime: new Date().toISOString(),
      }));
      const score = await redis.get(`score:${matchId}`);
      if (score) socket.send(score);
      await hub.join(socket, matchId, since === null ? null : replayFrom(since, latest));
    } catch (err) {
      console.error('ws:', err);
      socket.close(1011, 'INTERNAL');
    }
  });

  // A phone that lost signal never says goodbye. No pong since the last ping means it is gone.
  setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) { socket.terminate(); continue; }
      alive.delete(socket);
      socket.ping();
    }
  }, PING_MS).unref();

  // The simulator adds these up to see whether anyone is watching. The time shows if a report is old.
  setInterval(() => {
    redis.hset('viewers', config.INSTANCE_NAME, JSON.stringify({ count: hub.size, at: Date.now() })).catch(() => {});
  }, COUNT_MS).unref();

  return hub;
}
