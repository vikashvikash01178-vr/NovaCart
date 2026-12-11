const { verifyJwt } = require('../utils/crypto');

function createAuthMiddleware(db, config) {
  async function authenticate(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload || !payload.sub) {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }

    const result = await db.query(
      'SELECT id, name, email, role, created_at AS "createdAt" FROM users WHERE id = $1',
      [Number(payload.sub)]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'User account no longer exists.' });
    }

    req.user = result.rows[0];
    next();
  }

  function requireRole(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
          error: 'Forbidden: admin privileges are required for this action.',
        });
      }
      next();
    };
  }

  return { authenticate, requireRole };
}

module.exports = { createAuthMiddleware };
