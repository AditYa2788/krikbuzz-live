import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { replayFrom } from '../src/matches/repository.js';
import { Hub, type SeqMessage } from '../src/realtime/hub.js';

class FakeSocket extends EventEmitter {
  OPEN = 1; readyState = 1; bufferedAmount = 0; terminated = false;
  sent: { type: string; seq?: number }[] = [];
  send(text: string) { this.sent.push(JSON.parse(text)); }
  terminate() { this.terminated = true; this.readyState = 3; }
  get seqs() { return this.sent.filter((m) => m.type === 'ball').map((m) => m.seq); }
}
const asSocket = (socket: FakeSocket) => socket as unknown as WebSocket;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const makeBall = (seq: number): SeqMessage => ({ type: 'ball', seq });

function setup(count: number) {
  const stored = range(1, count).map(makeBall);
  const hooks = { afterRead: async () => {} };
  const hub = new Hub(async (_match, since, limit) => {
    const rows = stored.filter((ball) => ball.seq > since).slice(0, limit);
    await hooks.afterRead();
    return rows;
  });
  const bowl = (seq: number) => { stored.push(makeBall(seq)); return hub.publish('demo', JSON.stringify(makeBall(seq))); };
  return { hub, hooks, stored, bowl };
}

describe('replayFrom', () => {
  it('keeps a real position, however old', () => expect(replayFrom(7, 90_000)).toBe(7));
  it('starts a new fan at the recent balls', () => {
    expect(replayFrom(0, 90_000)).toBe(89_500);
    expect(replayFrom(0, 20)).toBe(0);
  });
  it('treats a seq from the future as up to date', () => expect(replayFrom(500, 100)).toBe(100));
});

describe('Hub', () => {
  it('replays missed balls in order, then goes live', async () => {
    const { hub, bowl } = setup(5);
    const socket = new FakeSocket();
    await hub.join(asSocket(socket), 'demo', 2);
    await bowl(6);
    expect(socket.seqs).toEqual([3, 4, 5, 6]);
  });

  it('loses nothing when balls arrive in the middle of a replay', async () => {
    const { hub, hooks, bowl } = setup(5);
    // Runs after the query took its snapshot but before the replay is sent: the worst moment.
    hooks.afterRead = async () => { hooks.afterRead = async () => {}; await bowl(6); await bowl(7); };
    const socket = new FakeSocket();
    await hub.join(asSocket(socket), 'demo', 0);
    await bowl(8);
    expect(socket.seqs).toEqual(range(1, 8));
  });

  it('sends no duplicate when a ball is both in the replay and published live', async () => {
    const { hub, stored } = setup(5);
    stored.push(makeBall(6)); // inserted, not published yet
    const socket = new FakeSocket();
    await hub.join(asSocket(socket), 'demo', 4);
    await hub.publish('demo', JSON.stringify(makeBall(6)));
    expect(socket.seqs).toEqual([5, 6]);
  });

  it('replays long histories in chunks', async () => {
    const { hub } = setup(2500);
    const socket = new FakeSocket();
    await hub.join(asSocket(socket), 'demo', 0);
    expect(socket.seqs).toEqual(range(1, 2500));
  });

  it('fills a hole left by lost Redis messages', async () => {
    const { hub, stored, bowl } = setup(5);
    const socket = new FakeSocket();
    await hub.join(asSocket(socket), 'demo', 5);
    await bowl(6);
    stored.push(makeBall(7), makeBall(8)); // never published
    await bowl(9);
    expect(socket.seqs).toEqual([6, 7, 8, 9]);
  });

  it('sends only live balls without since, and drops clients that are stuck', async () => {
    const { hub, bowl } = setup(5);
    const live = new FakeSocket();
    const stuck = new FakeSocket();
    stuck.bufferedAmount = 50_000_000;
    await hub.join(asSocket(live), 'demo', null);
    await hub.join(asSocket(stuck), 'demo', null);
    await bowl(6);
    expect(live.seqs).toEqual([6]);
    expect(stuck.terminated).toBe(true);
  });
});
