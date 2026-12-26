/**
 * Connects many fans to the live link, checks that every ball reaches every fan,
 * and that a reconnecting fan gets exactly the balls they missed.
 * Run: node loadtest/ws50.ts [site] [clients] [seconds]   (needs npm ci in server/ first)
 */
import { createRequire } from 'node:module';
// `ws` is installed in server/, so load it from there.
const WebSocket = createRequire(new URL('../server/package.json', import.meta.url))('ws') as typeof import('ws').WebSocket;

const site = process.argv[2] ?? 'https://krikbuzz.indiasouthcentral.cloudapp.azure.com';
const clientCount = Number(process.argv[3] ?? 50);
const seconds = Number(process.argv[4] ?? 40);
const wsUrl = site.replace(/^http/, 'ws') + '/ws?matchId=demo';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How far the server clock is ahead of ours, taken from the fastest of several requests. */
async function clockOffset(): Promise<{ offset: number; error: number }> {
  const samples = await Promise.all(Array.from({ length: 8 }, measureClock));
  return samples.reduce((best, sample) => (sample.error < best.error ? sample : best));
}

function measureClock(): Promise<{ offset: number; error: number }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    let pingedAt = 0;
    let rtt: number | null = null;
    let hello: { serverTime: number; receivedAt: number } | null = null;
    const finish = () => {
      if (rtt === null || hello === null) return;
      socket.close();
      resolve({ offset: hello.serverTime + rtt / 2 - hello.receivedAt, error: rtt / 2 });
    };
    socket.on('open', () => { pingedAt = Date.now(); socket.ping(); });
    socket.on('pong', () => { rtt = Date.now() - pingedAt; finish(); });
    socket.on('message', (data) => {
      const message = JSON.parse(String(data));
      if (message.type !== 'hello') return;
      hello = { serverTime: Date.parse(message.serverTime), receivedAt: Date.now() };
      finish();
    });
    socket.on('error', reject);
  });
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
// Start counting after a first ball, once every client is surely connected.
await sleep(1000);
arrivals.clear();
while (arrivals.size === 0) await sleep(50);
const startSeq = Math.max(...arrivals.keys());
await sleep(seconds * 1000);
const endSeq = Math.max(...arrivals.keys());
await sleep(1500); // let the last counted ball reach everyone
sockets.forEach((socket) => socket.close());

const counted = [...arrivals.entries()].filter(([seq]) => seq > startSeq && seq <= endSeq);
const latencies = counted.flatMap(([, ball]) => ball.times.map((time) => time - ball.createdAt)).sort((a, b) => a - b);
const spreads = counted.map(([, ball]) => Math.max(...ball.times) - Math.min(...ball.times));
const slowBalls = counted.map(([seq, ball]) => ({ seq, slowClients: ball.times.filter((time) => time - ball.createdAt > 1000).length })).filter((ball) => ball.slowClients > 0);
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
  deliveries: latencies.length, slowBalls,
  maxSpreadBetweenClientsMs: Math.max(...spreads), maxGapBetweenBallsMs: Math.max(...gaps),
  replay: { since, received: replayed.length, inOrderNoGapsNoDuplicates: replayOk },
};
console.log(JSON.stringify(report, null, 2));
const passed = expected.length > 0 && complete === clientCount && percentile(1) < 1000 && replayOk;
console.log(passed ? 'PASS' : 'FAIL');
process.exit(passed ? 0 : 1);
