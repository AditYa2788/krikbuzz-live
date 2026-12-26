import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { askRoutes } from './ask/routes.js';
import { authRoutes } from './auth/routes.js';
import { chatRoutes } from './chat/routes.js';
import { errorHandler, HttpError } from './http/errors.js';
import { matchRoutes } from './matches/routes.js';
import { predictionRoutes } from './predictions/routes.js';
import { pushRoutes } from './push/routes.js';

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

  app.use('/api/auth', authRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/matches', matchRoutes, predictionRoutes, chatRoutes, askRoutes);

  app.use('/api', () => {
    throw new HttpError(404, 'NOT_FOUND', 'No such endpoint.');
  });
  app.use(errorHandler);

  return app;
}
