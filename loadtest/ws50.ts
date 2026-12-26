/**
 * Connects many fans to the live link, checks that every ball reaches every fan,
 * and that a reconnecting fan gets exactly the balls they missed.
 * Run from server/: npx tsx ../loadtest/ws50.ts [site] [clients] [seconds]
 */
import { createRequire } from 'node:module';
// `ws` is installed in server/, so load it from there.
const WebSocket = createRequire(new URL('../server/package.json', import.meta.url))('ws') as typeof import('ws').WebSocket;

const site = process.argv[2] ?? 'https://16-178-63-211.sslip.io';
const clientCount = Number(process.argv[3] ?? 50);
const seconds = Number(process.argv[4] ?? 40);
const wsUrl = site.replace(/^http/, 'ws') + '/ws?matchId=demo';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How far the server clock is ahead of ours, taken from the fastest of several requests. */
async function clockOffset(): Promise<{ offset: number; error: number }> {
  let best = { offset: 0, error: Infinity };
  for (let i = 0; i < 8; i += 1) {
    const socket = new WebSocket(wsUrl);
    const result = await new Promise<{ offset: number; error: number }>((resolve, reject) => {
      let sent = 0;
      socket.on('open', () => { sent = Date.now(); socket.ping(); });
      let rtt = 0;
      socket.on('pong', () => { rtt = Date.now() - sent; });
      socket.on('message', (data) => {
        const message = JSON.parse(String(data));
        if (message.type !== 'hello') return;
        const received = Date.now();
        setTimeout(() => { socket.close(); resolve({ offset: Date.parse(message.serverTime) + rtt / 2 - received, error: rtt / 2 }); }, 600);
      });
      socket.on('error', reject);
    });
    if (result.error < best.error) best = result;
  }
  return best;
}

interface Fan { seqs: number[]; instance: string }
const arrivals = new Map<number, { createdAt: number; times: number[] }>();

const { offset, error } = await clockOffset();
const fans: Fan[] = [];
const sockets = await Promise.all(Array.from({ length: clientCount }, () => new Promise<InstanceType<typeof WebSocket>>((resolve, reject) => {
  const fan: Fan = { seqs: [], instance: '?' };
  fans.push(fan);
  const socket = new WebSocket(wsUrl);
  socket.on('open', () => resolve(socket));
  socket.on('error', reject);
  socket.on('message', (data) => {
    const now = Date.now() + offset;
    const message = JSON.parse(String(data));
    if (message.type === 'hello') fan.instance = message.instance;
    if (message.type !== 'ball') return;
    fan.seqs.push(message.seq);
    const entry = arrivals.get(message.seq) ?? { createdAt: Date.parse(message.createdAt), times: [] };
    entry.times.push(now);
    arrivals.set(message.seq, entry);
  });
})));
await sleep(1000);
const startSeq = Math.max(0, ...arrivals.keys());
await sleep(seconds * 1000);
const endSeq = Math.max(...arrivals.keys());
await sleep(1500); // let the last counted ball reach everyone
sockets.forEach((socket) => socket.close());

const counted = [...arrivals.entries()].filter(([seq]) => seq > startSeq && seq <= endSeq);
const latencies = counted.flatMap(([, ball]) => ball.times.map((time) => time - ball.createdAt)).sort((a, b) => a - b);
const spreads = counted.map(([, ball]) => Math.max(...ball.times) - Math.min(...ball.times));
const percentile = (p: number) => Math.round(latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))]!);
const expected = Array.from({ length: endSeq - startSeq }, (_, i) => startSeq + 1 + i);
const complete = fans.filter((fan) => fan.seqs.filter((seq) => seq > startSeq && seq <= endSeq).join() === expected.join()).length;
const starts = counted.map(([, ball]) => ball.createdAt).sort((a, b) => a - b);
const gaps = starts.slice(1).map((time, i) => time - starts[i]!);

// Reconnect as a fan who last saw the ball 20 before the end, then stay for live balls.
const since = Math.max(0, endSeq - 20);
const replayed: number[] = [];
const back = new WebSocket(`${wsUrl}&since=${since}`);
back.on('message', (data) => { const message = JSON.parse(String(data)); if (message.type === 'ball') replayed.push(message.seq); });
await sleep(8000);
back.close();
const replayOk = replayed.length > 20 && replayed.every((seq, i) => seq === since + 1 + i);

const report = {
  site, clients: clientCount, instances: Object.fromEntries([...new Set(fans.map((f) => f.instance))].map((name) => [name, fans.filter((f) => f.instance === name).length])),
  balls: expected.length, clientsWithEveryBallInOrder: complete,
  latencyMs: { p50: percentile(0.5), p95: percentile(0.95), max: percentile(1), clockErrorMs: Math.round(error) },
  maxSpreadBetweenClientsMs: Math.max(...spreads), maxGapBetweenBallsMs: Math.max(...gaps),
  replay: { since, received: replayed.length, inOrderNoGapsNoDuplicates: replayOk },
};
console.log(JSON.stringify(report, null, 2));
const passed = expected.length > 0 && complete === clientCount && percentile(1) < 1000 && replayOk;
console.log(passed ? 'PASS' : 'FAIL');
process.exit(passed ? 0 : 1);
