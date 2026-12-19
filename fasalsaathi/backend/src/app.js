import express from 'express';
import adviseRouter from './routes/advise.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Allow the Vite dev server to call this backend locally
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Images (Step 7) arrive as base64 JSON; API Gateway caps payloads at 10 MB anyway.
  app.use(express.json({ limit: '4mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'fasalsaathi-api',
      time: new Date().toISOString(),
    });
  });

  app.use('/advise', adviseRouter);

  // Unknown route -> JSON 404 (keeps the frontend's error handling simple)
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Last-resort error handler: never leak stack traces to clients
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({ error: status === 500 ? 'Internal error' : err.message });
  });

  return app;
}
