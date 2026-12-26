import { migrateUp } from '../db/migrate.js';
import { createRedis, redis } from '../redis.js';
import { COMMAND_TTL_MS, commandQueue, replyKey, type QueuedCommand } from './commands.js';
import { becomeLeader } from './leaderLock.js';
import { Simulator } from './simulator.js';

const MATCH_ID = 'demo';

await migrateUp();
const lock = await becomeLeader('simulator');
const simulator = new Simulator(MATCH_ID);
await simulator.load();
simulator.start();
console.log('simulator: started');

// Hand the lock over straight away on a deploy, instead of making the next one wait for it to expire.
process.on('SIGTERM', () => {
  lock.release().finally(() => process.exit(0));
});

const blocking = createRedis();
for (;;) {
  try {
    const item = await blocking.brpop(commandQueue(MATCH_ID), 0);
    if (!item) continue;
    const { id, sentAt, command } = JSON.parse(item[1]) as QueuedCommand;
    // The admin has already been told that this one failed.
    if (Date.now() - sentAt > COMMAND_TTL_MS) continue;
    const result = await simulator.run(command);
    await redis.multi().lpush(replyKey(id), JSON.stringify(result)).expire(replyKey(id), 10).exec();
  } catch (err) {
    console.error('command failed:', err);
  }
}
