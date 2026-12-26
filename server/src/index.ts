import { createServer } from 'node:http';
import { createApp } from './app.js';
import { seedDemoUsers } from './auth/service.js';
import { config } from './config.js';
import { migrateUp } from './db/migrate.js';
import { attachWebSockets } from './realtime/server.js';

await migrateUp();
await seedDemoUsers();

const server = createServer(createApp());
await attachWebSockets(server);
// End at once on a deploy. Fans reconnect to the other copy and replay what they missed.
process.on('SIGTERM', () => process.exit(0));

server.listen(config.PORT, () => console.log(`${config.INSTANCE_NAME} listening on ${config.PORT}`));
