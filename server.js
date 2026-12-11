const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { getConfig } = require('./src/config');
const { createPostgresDatabase } = require('./src/db/postgres');
const { createAuthMiddleware } = require('./src/middleware/auth');
const { createAuthRouter } = require('./src/routes/auth');
const { createProductsRouter } = require('./src/routes/products');
const { createCartRouter } = require('./src/routes/cart');
const { createOrdersRouter } = require('./src/routes/orders');

async function createApp(overrides = {}) {
  const config = getConfig(overrides);
  const db = await createPostgresDatabase(config);
  const app = express();
  const server = http.createServer(app);
  const authMiddleware = createAuthMiddleware(db, config);

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (req, res) => {
    await db.query('SELECT 1');
    res.json({
      status: 'ok',
      database: db.driver === 'pg' ? 'postgresql' : 'postgresql-embedded',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db, config, authMiddleware));
  app.use('/api/products', createProductsRouter(db, authMiddleware));
  app.use('/api/cart', createCartRouter(db, authMiddleware));
  app.use('/api/orders', createOrdersRouter(db, authMiddleware));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));

  app.use((req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use((err, req, res, _next) => {
    console.error('Unhandled error:', err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  async function close() {
    await new Promise((resolve) => server.close(() => resolve()));
    await db.close();
  }

  return { app, server, db, config, close };
}

if (require.main === module) {
  createApp()
    .then(({ server, config, db }) => {
      server.listen(config.port, () => {
        console.log(
          `NovaCart E-Commerce running at http://localhost:${config.port} (DB: ${db.driver})`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}

module.exports = { createApp };
