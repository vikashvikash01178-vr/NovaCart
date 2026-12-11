const express = require('express');
const { validateProductInput } = require('../utils/validate');

function formatProduct(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    price: Number(row.price),
    category: row.category,
    stock: Number(row.stock),
    imageUrl: row.image_url,
    badge: row.badge || '',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSlug(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'product'}-${suffix}`;
}

function createProductsRouter(db, { authenticate, requireRole }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { category, q, sort } = req.query;
    const conditions = ['is_active = TRUE'];
    const params = [];

    if (category && typeof category === 'string' && category !== 'All') {
      params.push(category.trim());
      conditions.push(`category = $${params.length}`);
    }

    if (q && typeof q === 'string' && q.trim().length > 0) {
      params.push(`%${q.trim()}%`);
      conditions.push(`(name ILIKE $${params.length} OR description ILIKE $${params.length} OR category ILIKE $${params.length})`);
    }

    let orderBy = 'id ASC';
    if (sort === 'price_asc') orderBy = 'price ASC, id ASC';
    else if (sort === 'price_desc') orderBy = 'price DESC, id ASC';
    else if (sort === 'newest') orderBy = 'id DESC';

    const sql = `SELECT * FROM products WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}`;
    const result = await db.query(sql, params);

    const catResult = await db.query(
      'SELECT DISTINCT category FROM products WHERE is_active = TRUE ORDER BY category ASC'
    );

    res.json({
      products: result.rows.map(formatProduct),
      categories: catResult.rows.map((r) => r.category),
    });
  });

  router.get('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const result = await db.query('SELECT * FROM products WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    res.json({ product: formatProduct(result.rows[0]) });
  });

  router.post('/', authenticate, requireRole('admin'), async (req, res) => {
    const body = req.body || {};
    const errors = validateProductInput(body, { partial: false });
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const inserted = await db.query(
      `INSERT INTO products (name, slug, description, price, category, stock, image_url, badge)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        body.name.trim(),
        toSlug(body.name),
        (body.description || '').trim(),
        Number(body.price).toFixed(2),
        body.category.trim(),
        body.stock !== undefined ? Number(body.stock) : 10,
        (body.imageUrl || '').trim() || '/images/products/default.svg',
        (body.badge || '').trim(),
      ]
    );

    res.status(201).json({ product: formatProduct(inserted.rows[0]) });
  });

  router.patch('/:id', authenticate, requireRole('admin'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const existingRes = await db.query('SELECT * FROM products WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    const existing = existingRes.rows[0];

    const body = req.body || {};
    const errors = validateProductInput(body, { partial: true });
    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], errors });
    }

    const updated = await db.query(
      `UPDATE products
       SET name = $1,
           description = $2,
           price = $3,
           category = $4,
           stock = $5,
           image_url = $6,
           badge = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        body.name !== undefined ? body.name.trim() : existing.name,
        body.description !== undefined ? (body.description || '').trim() : existing.description,
        body.price !== undefined ? Number(body.price).toFixed(2) : existing.price,
        body.category !== undefined ? body.category.trim() : existing.category,
        body.stock !== undefined ? Number(body.stock) : existing.stock,
        body.imageUrl !== undefined
          ? (body.imageUrl || '').trim() || '/images/products/default.svg'
          : existing.image_url,
        body.badge !== undefined ? (body.badge || '').trim() : existing.badge,
        id,
      ]
    );

    res.json({ product: formatProduct(updated.rows[0]) });
  });

  router.delete('/:id', authenticate, requireRole('admin'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const deleted = await db.query('DELETE FROM products WHERE id = $1 RETURNING id', [id]);
    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    res.json({ deleted: true, id });
  });

  return router;
}

module.exports = { createProductsRouter };
