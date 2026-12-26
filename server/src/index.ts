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
server.listen(config.PORT, () => console.log(`${config.INSTANCE_NAME} listening on ${config.PORT}`));
