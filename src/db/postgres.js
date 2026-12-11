const fs = require('node:fs');
const { Pool } = require('pg');
const { PGlite } = require('@electric-sql/pglite');
const { hashPassword } = require('../utils/crypto');

async function createPostgresDatabase(config) {
  let driver = 'pglite';
  let pool = null;
  let pglite = null;

  if (config.databaseUrl) {
    driver = 'pg';
    pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
    });
    await pool.query('SELECT 1');
  } else {
    if (config.pgDataDir === ':memory:' || config.pgDataDir === 'memory://') {
      pglite = new PGlite('memory://');
    } else {
      fs.mkdirSync(config.pgDataDir, { recursive: true });
      pglite = new PGlite(config.pgDataDir);
    }
    await pglite.waitReady;
  }

  const db = {
    driver,
    async query(sql, params = []) {
      if (pool) {
        return pool.query(sql, params);
      }
      return pglite.query(sql, params);
    },
    async exec(sql) {
      if (pool) {
        return pool.query(sql);
      }
      return pglite.exec(sql);
    },
    async transaction(fn) {
      if (pool) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({
            query: (sql, params = []) => client.query(sql, params),
          });
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      }
      return pglite.transaction((tx) =>
        fn({
          query: (sql, params = []) => tx.query(sql, params),
        })
      );
    },
    async close() {
      if (pool) await pool.end();
      if (pglite) await pglite.close();
    },
  };

  await initSchema(db);
  await seedDatabase(db, config);
  return db;
}

async function initSchema(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name VARCHAR(140) NOT NULL,
      slug VARCHAR(160) NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      price NUMERIC(10, 2) NOT NULL CHECK (price > 0),
      category VARCHAR(50) NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      image_url TEXT NOT NULL DEFAULT '/images/products/default.svg',
      badge VARCHAR(40) NOT NULL DEFAULT '',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_number VARCHAR(40) NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
      total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
      shipping_address JSONB NOT NULL,
      payment_method VARCHAR(20) NOT NULL DEFAULT 'card',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name VARCHAR(140) NOT NULL,
      unit_price NUMERIC(10, 2) NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0)
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  `);
}

async function seedDatabase(db, config) {
  if (Boolean(config.adminEmail) !== Boolean(config.adminPassword)) {
    throw new Error('Set both ADMIN_EMAIL and ADMIN_PASSWORD to bootstrap an admin account.');
  }

  const userCountRes = await db.query('SELECT COUNT(*)::int AS count FROM users');
  if (userCountRes.rows[0].count === 0 && config.adminEmail && config.adminPassword) {
    await db.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)`,
      ['Store Admin', config.adminEmail.trim().toLowerCase(), hashPassword(config.adminPassword), 'admin']
    );
  }

  const productCountRes = await db.query('SELECT COUNT(*)::int AS count FROM products');
  if (productCountRes.rows[0].count === 0) {
    const products = [
      {
        name: 'AeroPulse Wireless ANC Headphones',
        slug: 'aeropulse-wireless-anc-headphones',
        description:
          'Studio-grade active noise cancellation, 40-hour battery life, multipoint Bluetooth 5.3, and memory-foam ear cushions.',
        price: 149.99,
        category: 'Audio',
        stock: 18,
        image_url: '/images/products/headphones.svg',
        badge: 'Best Seller',
      },
      {
        name: 'Kinetix 75% Mechanical Keyboard',
        slug: 'kinetix-75-mechanical-keyboard',
        description:
          'Hot-swappable tactile switches, anodized aluminum frame, PBT keycaps, and tri-mode wireless connectivity.',
        price: 119.0,
        category: 'Workspace',
        stock: 14,
        image_url: '/images/products/keyboard.svg',
        badge: 'New',
      },
      {
        name: 'VeloFit Pro Smart Watch',
        slug: 'velofit-pro-smart-watch',
        description:
          'AMOLED always-on display, continuous heart rate & SpO2 tracking, built-in GPS, and 10-day battery endurance.',
        price: 189.5,
        category: 'Wearables',
        stock: 9,
        image_url: '/images/products/smartwatch.svg',
        badge: 'Trending',
      },
      {
        name: 'Lumina Arc Architect Desk Lamp',
        slug: 'lumina-arc-architect-desk-lamp',
        description:
          'Stepless color temperature (2700K–6500K), glare-free asymmetric light bar, and touch dimmer controls.',
        price: 64.0,
        category: 'Workspace',
        stock: 25,
        image_url: '/images/products/desklamp.svg',
        badge: '',
      },
      {
        name: 'NomadTech 24L Laptop Backpack',
        slug: 'nomadtech-24l-laptop-backpack',
        description:
          'Water-resistant ballistic nylon, suspended 16-inch laptop sleeve, hidden passport pocket, and luggage pass-through.',
        price: 89.0,
        category: 'Accessories',
        stock: 16,
        image_url: '/images/products/backpack.svg',
        badge: 'Top Rated',
      },
      {
        name: 'HyperLink 8-in-1 USB-C Hub',
        slug: 'hyperlink-8-in-1-usbc-hub',
        description:
          '4K 60Hz HDMI output, 100W Power Delivery passthrough, Gigabit Ethernet, SD/TF card reader, and dual USB 3.2 ports.',
        price: 49.99,
        category: 'Accessories',
        stock: 32,
        image_url: '/images/products/usbc-hub.svg',
        badge: '',
      },
      {
        name: 'Velocity 2TB Portable NVMe SSD',
        slug: 'velocity-2tb-portable-nvme-ssd',
        description:
          'Up to 1050 MB/s read speeds over USB 3.2 Gen 2, shock-resistant aluminum shell, hardware AES-256 encryption.',
        price: 169.0,
        category: 'Storage',
        stock: 7,
        image_url: '/images/products/ssd.svg',
        badge: 'Low Stock',
      },
      {
        name: 'ThermoCraft Insulated Tumbler',
        slug: 'thermocraft-insulated-tumbler',
        description:
          'Double-wall vacuum stainless steel with ceramic interior coating to keep coffee hot for 8 hours without metallic taste.',
        price: 28.5,
        category: 'Accessories',
        stock: 40,
        image_url: '/images/products/tumbler.svg',
        badge: '',
      },
    ];

    for (const p of products) {
      await db.query(
        `INSERT INTO products (name, slug, description, price, category, stock, image_url, badge)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [p.name, p.slug, p.description, p.price, p.category, p.stock, p.image_url, p.badge]
      );
    }
  }
}

module.exports = { createPostgresDatabase };
