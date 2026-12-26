import type { WebSocket } from 'ws';

export interface SeqMessage { type: 'ball'; seq: number }
/** Must return balls with seq > since, oldest first, at most `limit`. */
export type LoadBalls = (matchId: string, since: number, limit: number) => Promise<SeqMessage[]>;

const REPLAY_CHUNK = 1000;
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

interface Pending { seq: number | null; text: string }
interface Client {
  socket: WebSocket;
  /** Highest ball seq sent to this client. Nothing at or below it is sent again. */
  lastSeq: number;
  /** While old balls are being replayed, live messages wait here. null = live. */
  waiting: Pending[] | null;
}

/** Sends every event of a match to every socket watching it on this instance. */
export class Hub {
  private rooms = new Map<string, Set<Client>>();
  private lastSeen = new Map<string, number>();
  private queues = new Map<string, Promise<void>>();

  constructor(private loadBalls: LoadBalls) {}

  get size(): number {
    let total = 0;
    for (const room of this.rooms.values()) total += room.size;
    return total;
  }

  /** `since` null means "live only". */
  async join(socket: WebSocket, matchId: string, since: number | null): Promise<void> {
    const client: Client = { socket, lastSeq: since ?? 0, waiting: since === null ? null : [] };
    const room = this.rooms.get(matchId) ?? new Set();
    this.rooms.set(matchId, room);
    // Join BEFORE reading the database. A ball bowled during the read then lands
    // in `waiting` instead of falling between "history" and "live".
    room.add(client);
    socket.on('close', () => {
      room.delete(client);
      if (room.size === 0 && this.rooms.get(matchId) === room) this.rooms.delete(matchId);
    });
    if (client.waiting) await this.replay(client, matchId);
  }

  private async replay(client: Client, matchId: string): Promise<void> {
    for (;;) {
      const balls = await this.loadBalls(matchId, client.lastSeq, REPLAY_CHUNK);
      for (const ball of balls) this.send(client, ball.seq, JSON.stringify(ball));
      if (balls.length < REPLAY_CHUNK) break;
      await this.drain(client.socket);
      if (client.socket.readyState !== client.socket.OPEN) return;
    }
    // No await from here on, so no new message can slip in while we flush.
    // send() drops balls the replay already covered.
    const waiting = client.waiting ?? [];
    client.waiting = null;
    for (const message of waiting) this.send(client, message.seq, message.text);
  }

  /** Lets a slow phone catch up before we queue the next chunk in memory. */
  private async drain(socket: WebSocket): Promise<void> {
    while (socket.readyState === socket.OPEN && socket.bufferedAmount > MAX_BUFFERED_BYTES / 4) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  /** Called with each raw message from Redis. One queue per match keeps them in order. */
  publish(matchId: string, text: string): Promise<void> {
    const previous = this.queues.get(matchId) ?? Promise.resolve();
    const task = previous.then(() => this.handle(matchId, text)).catch((err) => console.error('hub:', err));
    this.queues.set(matchId, task);
    return task;
  }

  private async handle(matchId: string, text: string): Promise<void> {
    const event = JSON.parse(text) as { type: string; seq: number };
    if (event.type !== 'ball') return this.broadcast(matchId, null, text);

    // Redis pub/sub forgets messages sent while we were disconnected.
    // A jump in seq reveals that, and the database fills the hole.
    const last = this.lastSeen.get(matchId);
    if (last !== undefined && event.seq > last + 1) {
      const missed = await this.loadBalls(matchId, last, REPLAY_CHUNK);
      for (const ball of missed) if (ball.seq < event.seq) this.broadcast(matchId, ball.seq, JSON.stringify(ball));
    }
    this.lastSeen.set(matchId, Math.max(last ?? 0, event.seq));
    this.broadcast(matchId, event.seq, text);
  }

  private broadcast(matchId: string, seq: number | null, text: string): void {
    // `text` is serialized once and shared by every socket.
    for (const client of this.rooms.get(matchId) ?? []) {
      if (client.waiting) client.waiting.push({ seq, text });
      else this.send(client, seq, text);
    }
  }

  private send(client: Client, seq: number | null, text: string): void {
    if (seq !== null) {
      if (seq <= client.lastSeq) return;
      client.lastSeq = seq;
    }
    if (client.socket.readyState !== client.socket.OPEN) return;
    // A stuck client must not fill our memory. It can reconnect and replay.
    if (client.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      client.socket.terminate();
      return;
    }
    client.socket.send(text);
  }
}
