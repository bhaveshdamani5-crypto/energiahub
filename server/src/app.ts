import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler, notFound } from './middleware/error';
import authRoutes from './routes/auth';
import configRoutes from './routes/config';
import readingsRoutes from './routes/readings';
import dashboardRoutes from './routes/dashboard';
import leaderboardRoutes from './routes/leaderboard';
import solarRoutes from './routes/solar';
import geoRoutes from './routes/geo';

export function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({
    origin: (origin, callback) => {
      const localDevelopmentOrigin = env.NODE_ENV !== 'production' && /^http:\/\/localhost:30\d{2}$/.test(origin ?? '');
      callback(null, !origin || origin === env.CLIENT_ORIGIN || localDevelopmentOrigin);
    },
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: env.NODE_ENV === 'test' ? 100000 : 300,
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) =>
        res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' } }),
    }),
  );

  app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() } }));
  app.use('/api/config', configRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/readings', readingsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/leaderboard', leaderboardRoutes);
  app.use('/api/solar', solarRoutes);
  app.use('/api/geo', geoRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
