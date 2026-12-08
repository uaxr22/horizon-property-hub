import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import { config, d365Configured, bcConfigured } from './config';
import { pool } from './db';
import { migrate } from './db/migrate';
import { authRouter, requireAuth } from './auth';
import { crudRouter } from './routes/crud';
import { opsRouter } from './routes/operations';
import { integrationsRouter } from './routes/integrations';
import { syncD365All } from './integrations/dynamicsCrm';
import { syncBCAll } from './integrations/businessCentral';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(morgan('tiny'));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', d365: d365Configured() ? 'live' : 'demo', bc: bcConfigured() ? 'live' : 'demo' });
  } catch {
    res.status(503).json({ status: 'db-unavailable' });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/integrations', requireAuth, integrationsRouter);
app.use('/api', requireAuth, opsRouter);
app.use('/api', requireAuth, crudRouter);

// Optionally serve the built frontend (nginx does this in production; handy for local runs)
const webDist = process.env.WEB_DIST || path.join(__dirname, '../../frontend/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  const status = err.code === '23505' ? 409 : err.code?.startsWith?.('23') || err.code === '22P02' || err.code === '22007' ? 400 : 500;
  res.status(status).json({ error: err.detail || err.message || 'Server error' });
});

async function start() {
  for (let attempt = 1; ; attempt++) {
    try { await migrate(); break; } catch (e: any) {
      if (attempt >= 10) throw e;
      console.log(`Database not ready (${e.message}), retrying in 3s...`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Horizon Hub API on :${config.port} | D365: ${d365Configured() ? 'live' : 'demo'} | BC: ${bcConfigured() ? 'live' : 'demo'}`);
  });

  if (config.syncIntervalMinutes > 0) {
    const run = async () => {
      try { await syncD365All(); await syncBCAll(); } catch (e) { console.error('Scheduled sync failed', e); }
    };
    setInterval(run, config.syncIntervalMinutes * 60_000);
    console.log(`Scheduled sync every ${config.syncIntervalMinutes} minutes`);
  }
}

start().catch((e) => { console.error(e); process.exit(1); });
