const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_DEV_SECRET = crypto.randomBytes(32).toString('hex');

function getConfig(overrides = {}) {
  return {
    port: Number(overrides.port ?? process.env.PORT ?? 4000),
    jwtSecret: overrides.jwtSecret ?? process.env.JWT_SECRET ?? DEFAULT_DEV_SECRET,
    jwtExpiresInSeconds: Number(overrides.jwtExpiresInSeconds ?? 60 * 60 * 24 * 7),
    databaseUrl: overrides.databaseUrl ?? process.env.DATABASE_URL ?? '',
    pgDataDir:
      overrides.pgDataDir ??
      process.env.PG_DATA_DIR ??
      path.join(__dirname, '..', 'data', 'pgdata'),
    pgSsl: (overrides.pgSsl ?? process.env.PGSSL) === 'true',
    adminEmail: overrides.adminEmail ?? process.env.ADMIN_EMAIL ?? null,
    adminPassword: overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? null,
  };
}

module.exports = { getConfig };
