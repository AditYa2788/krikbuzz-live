import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { createApp } from './app.js';
import { migrateUp } from './db/migrate.js';

await migrateUp();

const server = createServer(createApp());
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (socket) => {
  socket.on('error', () => socket.terminate());
  socket.send(JSON.stringify({ type: 'hello', instance: config.INSTANCE_NAME, serverTime: new Date().toISOString() }));
});

server.listen(config.PORT, () => console.log(`${config.INSTANCE_NAME} listening on ${config.PORT}`));
