import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, PROJECT_ROOT, resolveLlmConfig } from './config.js';
import { flushDb, seedCatalogIfNeeded } from './db.js';
import { startOrderSimulator, stopOrderSimulator } from './lib/simulator.js';
import { handleMcpHttpRequest } from './mcp/server.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { commerceRouter } from './routes/commerce.js';
import { evalRouter } from './routes/eval.js';
import { groupsRouter } from './routes/groups.js';
import { suggestionsRouter } from './routes/suggestions.js';
import { CommerceError } from './services/commerce.js';

export async function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Safe structured request logging (never logs Authorization headers or query tokens)
  app.use((req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/assets/')) {
      next();
      return;
    }
    const start = Date.now();
    res.on('finish', () => {
      if (process.env.NODE_ENV !== 'test') {
        console.log(
          `[http] ${req.method} ${req.path} ${res.statusCode} ${Date.now() - start}ms`
        );
      }
    });
    next();
  });

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : null;

  app.use(
    cors({
      origin: allowedOrigins ? (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)) : true,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'Accept'],
      exposedHeaders: ['Mcp-Session-Id'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    const llm = resolveLlmConfig();
    res.json({
      ok: true,
      service: 'twiggy-genie',
      mcp_endpoint: '/mcp',
      agent_mode: llm.provider === 'none' ? 'demo-fallback' : 'llm',
      llm_provider: llm.provider,
      llm_model: llm.model,
      high_value_threshold: CONFIG.highValueThreshold,
      order_step_seconds: CONFIG.orderStepSeconds,
    });
  });

  // Remote Streamable HTTP MCP Endpoint (authenticated per user via Bearer token)
  app.all('/mcp', async (req, res) => {
    await handleMcpHttpRequest(req, res);
  });

  // REST API routes
  app.use('/api/eval', evalRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/groups', groupsRouter);
  app.use('/api/suggestions', suggestionsRouter);
  app.use('/api', commerceRouter);

  // Serve built Genie web app (if present)
  const webDistDir = path.resolve(PROJECT_ROOT, 'dist', 'web');
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/mcp') &&
        req.path !== '/health'
      ) {
        res.sendFile(path.join(webDistDir, 'index.html'));
        return;
      }
      next();
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof CommerceError) {
      res.status(err.status).json({
        error: err.code,
        message: err.message,
        ...(err.details || {}),
      });
      return;
    }
    console.error('[server] unhandled error:', err instanceof Error ? err.message : err);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  });

  return app;
}

async function main() {
  const seed = await seedCatalogIfNeeded(false);
  console.log(
    `[db] Ready with ${seed.restaurants} restaurants and ${seed.dishes} dishes (seeded=${seed.seeded}).`
  );

  // Ensure demo account exists for quick testing
  const { queryOne, runWrite } = await import('./db.js');
  const { hashPassword } = await import('./lib/auth.js');
  const { getCityCentroid } = await import('./lib/geo.js');
  const existingDemo = await queryOne<{ id: string }>('SELECT id FROM users WHERE email = ?', [
    'demo@twiggy.app',
  ]);
  if (!existingDemo) {
    const now = new Date().toISOString();
    const cityInfo = getCityCentroid('Bengaluru');
    await runWrite(
      `INSERT INTO users
        (id, email, name, password_hash, diet, allergens_json, city, address, lat, lng, budget, is_eval, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        'usr_demo_aarav',
        'demo@twiggy.app',
        'Aarav Mehta',
        hashPassword('twiggy123'),
        'veg',
        JSON.stringify(['peanut']),
        'Bengaluru',
        cityInfo.defaultAddress,
        cityInfo.lat,
        cityInfo.lng,
        500,
        now,
        now,
      ]
    );
  }

  startOrderSimulator();
  const app = await createApp();
  const llm = resolveLlmConfig();

  const server = app.listen(CONFIG.port, () => {
    console.log(`\n🍲 Twiggy Genie server listening on http://localhost:${CONFIG.port}`);
    console.log(`   MCP endpoint : http://localhost:${CONFIG.port}/mcp (Streamable HTTP + Bearer auth)`);
    console.log(`   Eval token   : POST http://localhost:${CONFIG.port}/api/eval/token`);
    console.log(
      `   Agent mode   : ${llm.provider === 'none' ? 'demo-fallback (set GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY / OPENAI_API_KEY for LLM mode)' : `${llm.provider} (${llm.model})`}\n`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, flushing database and shutting down...`);
    stopOrderSimulator();
    flushDb();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[server] failed to start:', err);
    process.exit(1);
  });
}
