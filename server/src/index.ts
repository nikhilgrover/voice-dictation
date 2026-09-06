import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { initDatabase } from './db/database.js';
import { sessionRoutes } from './routes/sessionRoutes.js';
import { setupVoiceSocketHandler } from './gateway/VoiceSocketHandler.js';
import { metricsService } from './services/metricsService.js';
import { redisService } from './services/redisService.js';

const PORT = parseInt(process.env.PORT || '4001', 10);

async function bootstrap() {
  // 1. Initialize SQLite storage & WAL mode
  initDatabase();

  // 2. Setup Express REST layer
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'voice-dictation-gateway',
      redis: redisService.isAvailable() ? 'connected' : 'standalone',
      timestamp: new Date().toISOString()
    });
  });

  // Telemetry & Metrics endpoint
  app.get('/api/metrics', (req, res) => {
    res.json({
      metrics: metricsService.getSnapshot(),
      redisConnected: redisService.isAvailable(),
      timestamp: new Date().toISOString(),
    });
  });

  // REST API Routes
  app.use('/api/sessions', sessionRoutes);

  // 3. Create HTTP server
  const server = http.createServer(app);

  // 4. Attach WebSocket Voice Gateway
  const wss = new WebSocketServer({
    server,
    path: '/ws',
  });

  setupVoiceSocketHandler(wss);

  // 5. Start listening
  server.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🎙️ Voice Dictation Server running on http://localhost:${PORT}`);
    console.log(`🔌 Voice Gateway WebSocket ready at ws://localhost:${PORT}/ws`);
    console.log(`=======================================================`);
  });

  const shutdown = async () => {
    console.log('\n[Shutdown] Terminating voice server gracefully...');
    await redisService.disconnect();
    wss.close(() => {
      server.close(() => {
        console.log('[Shutdown] All connections closed. Exiting.');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
