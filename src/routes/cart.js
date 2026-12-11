const express = require('express');

async function getCartSnapshot(db, userId) {
  const result = await db.query(
    `SELECT
       c.id AS "cartItemId",
       c.quantity,
       p.id AS "productId",
       p.name,
       p.price,
       p.category,
       p.stock,
       p.image_url AS "imageUrl"
     FROM cart_items c
     JOIN products p ON p.id = c.product_id
     WHERE c.user_id = $1 AND p.is_active = TRUE
     ORDER BY c.id ASC`,
    [userId]
  );

  let subtotal = 0;
  let itemCount = 0;
  const items = result.rows.map((r) => {
    const unitPrice = Number(r.price);
    const quantity = Number(r.quantity);
    const lineTotal = Number((unitPrice * quantity).toFixed(2));
    subtotal += lineTotal;
    itemCount += quantity;
    return {
      cartItemId: r.cartItemId,
      productId: r.productId,
      name: r.name,
      price: unitPrice,
      category: r.category,
      stock: Number(r.stock),
      imageUrl: r.imageUrl,
      quantity,
      lineTotal,
    };
  });

  return {
    items,
    itemCount,
    subtotal: Number(subtotal.toFixed(2)),
  };
}

function createCartRouter(db, { authenticate }) {
  const router = express.Router();
  router.use(authenticate);

  router.get('/', async (req, res) => {
    const cart = await getCartSnapshot(db, req.user.id);
    res.json(cart);
  });

  router.post('/', async (req, res) => {
    const productId = Number(req.body?.productId);
    const quantity = req.body?.quantity !== undefined ? Number(req.body.quantity) : 1;

    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ error: 'Valid productId and positive quantity are required.' });
    }

    const prodRes = await db.query(
      'SELECT id, name, stock, is_active FROM products WHERE id = $1',
      [productId]
    );
    if (prodRes.rows.length === 0 || !prodRes.rows[0].is_active) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const product = prodRes.rows[0];
    const existingRes = await db.query(
      'SELECT quantity FROM cart_items WHERE user_id = $1 AND product_id = $2',
      [req.user.id, productId]
    );
    const currentQty = existingRes.rows[0]?.quantity || 0;
    const nextQty = currentQty + quantity;

    if (nextQty > product.stock) {
      return res.status(400).json({
        error: `Only ${product.stock} unit(s) of "${product.name}" available in stock.`,
      });
    }

    await db.query(
      `INSERT INTO cart_items (user_id, product_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, product_id)
       DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
      [req.user.id, productId, quantity]
    );

    const cart = await getCartSnapshot(db, req.user.id);
    res.status(201).json(cart);
  });

  router.patch('/:productId', async (req, res) => {
    const productId = Number(req.params.productId);
    const quantity = Number(req.body?.quantity);

    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 0) {
      return res.status(400).json({ error: 'Valid productId and non-negative quantity are required.' });
    }

    if (quantity === 0) {
      await db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
        req.user.id,
        productId,
      ]);
      const cart = await getCartSnapshot(db, req.user.id);
      return res.json(cart);
    }

    const prodRes = await db.query('SELECT id, name, stock FROM products WHERE id = $1', [productId]);
    if (prodRes.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    if (quantity > prodRes.rows[0].stock) {
      return res.status(400).json({
        error: `Only ${prodRes.rows[0].stock} unit(s) available in stock.`,
      });
    }

    const updated = await db.query(
      'UPDATE cart_items SET quantity = $1 WHERE user_id = $2 AND product_id = $3 RETURNING id',
      [quantity, req.user.id, productId]
    );

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: 'Item not found in your cart.' });
    }

    const cart = await getCartSnapshot(db, req.user.id);
    res.json(cart);
  });

  router.delete('/:productId', async (req, res) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId)) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    await db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
      req.user.id,
      productId,
    ]);
    const cart = await getCartSnapshot(db, req.user.id);
    res.json(cart);
  });

  router.delete('/', async (req, res) => {
    await db.query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id]);
    res.json({ items: [], itemCount: 0, subtotal: 0 });
  });

  return router;
}

module.exports = { createCartRouter };
