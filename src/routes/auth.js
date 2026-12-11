const express = require('express');
const { hashPassword, verifyPassword, signJwt } = require('../utils/crypto');
const { validateRegistration, isValidEmail } = require('../utils/validate');

function createAuthRouter(db, config, { authenticate }) {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    const { name, email, password } = req.body || {};
    const errors = validateRegistration({ name, email, password });
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const inserted = await db.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'user')
       RETURNING id, name, email, role, created_at AS "createdAt"`,
      [name.trim(), cleanEmail, hashPassword(password)]
    );

    const user = inserted.rows[0];
    const token = signJwt(
      { sub: user.id, role: user.role, email: user.email },
      config.jwtSecret,
      config.jwtExpiresInSeconds
    );

    res.status(201).json({ token, user });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Please enter both a valid email and password.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const result = await db.query(
      'SELECT id, name, email, password_hash, role, created_at AS "createdAt" FROM users WHERE email = $1',
      [cleanEmail]
    );

    const userRow = result.rows[0];
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      createdAt: userRow.createdAt,
    };

    const token = signJwt(
      { sub: user.id, role: user.role, email: user.email },
      config.jwtSecret,
      config.jwtExpiresInSeconds
    );

    res.json({ token, user });
  });

  router.get('/me', authenticate, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}

module.exports = { createAuthRouter };
