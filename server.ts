import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { UPLOADS_DIR, VEHICLE_UPLOADS_DIR, initSchema } from './server/db.ts';
import { seedInitialCatalogIfEmpty } from './server/seed.ts';
import { attachUser, initBootstrapTokenIfNeeded } from './server/auth.ts';
import { publicRouter } from './server/routes/publicRoutes.ts';
import { authRouter } from './server/routes/authRoutes.ts';
import { customerRouter } from './server/routes/customerRoutes.ts';
import { adminRouter } from './server/routes/adminRoutes.ts';
import { attachLiveVoiceWebSocket } from './server/liveVoiceServer.ts';

async function startServer() {
  initSchema();
  seedInitialCatalogIfEmpty();
  initBootstrapTokenIfNeeded();

  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT ?? 3000);

  app.use(express.json({ limit: '10mb' }));
  app.use(attachUser);

  // Serve public vehicle image uploads only (licence uploads stay behind authenticated /api/files/licence/:userId)
  app.use(
    '/api/public-uploads/vehicles',
    express.static(VEHICLE_UPLOADS_DIR, { maxAge: '1d' }),
  );
  // Ensure uploads dir exists
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  app.use('/api', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api', customerRouter);
  app.use('/api/admin', adminRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  attachLiveVoiceWebSocket(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: disableHmr ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PRUVO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PRUVO server:', err);
  process.exit(1);
});
