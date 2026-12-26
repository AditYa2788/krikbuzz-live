import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

export function createApp(): express.Express {
  const app = express();
  // Caddy is the one proxy in front of us, so trust exactly one hop for client IPs.
  app.set('trust proxy', 1);
  app.use(helmet());
  // Any origin is safe here: we use bearer tokens, not cookies.
  app.use(cors());
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
