import { randomUUID } from 'node:crypto';
import { redis } from '../redis.js';

const TTL_MS = 10_000;
const token = randomUUID();
// Check-and-act must be one step in Redis, or we could touch a lock that another simulator just took.
const RENEW = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

/** Waits until this process is the only simulator, then keeps the lock until it exits. */
export async function becomeLeader(name: string): Promise<{ release: () => Promise<void> }> {
  const key = `lock:${name}`;
  while ((await redis.set(key, token, 'PX', TTL_MS, 'NX')) !== 'OK') {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  let lastRenewal = Date.now();
  const timer = setInterval(() => {
    redis.eval(RENEW, 1, key, token, TTL_MS).then((renewed) => {
      if (renewed === 1) lastRenewal = Date.now();
      else quit('another simulator holds the lock');
    }).catch(() => {});
    if (Date.now() - lastRenewal > TTL_MS) quit('could not renew the lock');
  }, TTL_MS / 4);

  // Docker restarts us, and we then wait for our turn again.
  function quit(reason: string): never {
    console.error(`simulator: ${reason}, exiting`);
    process.exit(1);
  }
  return {
    release: async () => {
      clearInterval(timer);
      await redis.eval(RELEASE, 1, key, token);
    },
  };
}
