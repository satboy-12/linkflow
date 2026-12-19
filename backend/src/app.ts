import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.js';
import { linkedinRouter } from './routes/linkedin.js';
import { postsRouter } from './routes/posts.js';
import { mediaRouter } from './routes/media.js';
import { libraryRouter } from './routes/library.js';
import { analyticsRouter } from './routes/analytics.js';
import { aiRouter } from './routes/ai.js';
import { workflowsRouter } from './routes/workflows.js';
import { approvalsRouter } from './routes/approvals.js';
import { campaignsRouter } from './routes/campaigns.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 600,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.use('/uploads', express.static(env.uploadDir));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'linkflow-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/linkedin', linkedinRouter);
  app.use('/api/posts', postsRouter);
  app.use('/api/media', mediaRouter);
  app.use('/api/library', libraryRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/workflows', workflowsRouter);
  app.use('/api/campaigns', campaignsRouter);
  app.use('/api', approvalsRouter);

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[API Error]', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  );

  return app;
}
