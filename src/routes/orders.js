const express = require('express');
const {
  VALID_ORDER_STATUSES,
  VALID_PAYMENT_METHODS,
  validateShippingAddress,
} = require('../utils/validate');

function generateOrderNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `ORD-${year}-${rand}`;
}

async function attachItemsToOrders(db, orderRows) {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);
  const itemsRes = await db.query(
    `SELECT
       oi.id,
       oi.order_id AS "orderId",
       oi.product_id AS "productId",
       oi.product_name AS "productName",
       oi.unit_price AS "unitPrice",
       oi.quantity
     FROM order_items oi
     WHERE oi.order_id = ANY($1::int[])
     ORDER BY oi.id ASC`,
    [orderIds]
  );

  const byOrder = new Map();
  for (const item of itemsRes.rows) {
    if (!byOrder.has(item.orderId)) byOrder.set(item.orderId, []);
    byOrder.get(item.orderId).push({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      unitPrice: Number(item.unitPrice),
      quantity: Number(item.quantity),
      lineTotal: Number((Number(item.unitPrice) * Number(item.quantity)).toFixed(2)),
    });
  }

  return orderRows.map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    userId: o.user_id,
    customerName: o.customer_name || undefined,
    customerEmail: o.customer_email || undefined,
    status: o.status,
    totalAmount: Number(o.total_amount),
    shippingAddress: o.shipping_address,
    paymentMethod: o.payment_method,
    items: byOrder.get(o.id) || [],
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  }));
}

function createOrdersRouter(db, { authenticate, requireRole }) {
  const router = express.Router();
  router.use(authenticate);

  router.get('/', async (req, res) => {
    const isAdminAll = req.user.role === 'admin' && req.query.scope === 'all';
    const statusFilter = req.query.status;

    const conditions = [];
    const params = [];

    if (!isAdminAll) {
      params.push(req.user.id);
      conditions.push(`o.user_id = $${params.length}`);
    }

    if (statusFilter && VALID_ORDER_STATUSES.includes(statusFilter)) {
      params.push(statusFilter);
      conditions.push(`o.status = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const ordersRes = await db.query(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ${where}
       ORDER BY o.id DESC`,
      params
    );

    const orders = await attachItemsToOrders(db, ordersRes.rows);

    let stats = null;
    if (isAdminAll) {
      const kpiRes = await db.query(`
        SELECT
          COUNT(*)::int AS "totalOrders",
          COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total_amount ELSE 0 END), 0)::numeric(10,2) AS "revenue",
          COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'processing', 'shipped'))::int AS "activeOrders"
        FROM orders
      `);
      const prodRes = await db.query(`
        SELECT
          COUNT(*)::int AS "totalProducts",
          COUNT(*) FILTER (WHERE stock <= 5)::int AS "lowStockCount"
        FROM products
      `);
      stats = {
        totalOrders: kpiRes.rows[0].totalOrders,
        revenue: Number(kpiRes.rows[0].revenue),
        activeOrders: kpiRes.rows[0].activeOrders,
        totalProducts: prodRes.rows[0].totalProducts,
        lowStockCount: prodRes.rows[0].lowStockCount,
      };
    }

    res.json({ orders, stats });
  });

  router.get('/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    const orderRes = await db.query(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = $1`,
      [id]
    );

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const row = orderRes.rows[0];
    if (req.user.role !== 'admin' && row.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you cannot access another user’s order.' });
    }

    const [order] = await attachItemsToOrders(db, [row]);
    res.json({ order });
  });

  // Checkout: convert user's cart into an order atomically inside a PostgreSQL transaction
  router.post('/', async (req, res) => {
    const { shippingAddress, paymentMethod = 'card' } = req.body || {};
    const addrErrors = validateShippingAddress(shippingAddress);
    if (addrErrors.length > 0) {
      return res.status(400).json({ error: addrErrors[0], errors: addrErrors });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid payment method.' });
    }

    const cleanAddress = {
      fullName: String(shippingAddress.fullName).trim(),
      phone: String(shippingAddress.phone).trim(),
      street: String(shippingAddress.street).trim(),
      city: String(shippingAddress.city).trim(),
      postalCode: String(shippingAddress.postalCode).trim(),
    };

    try {
      const createdOrderId = await db.transaction(async (tx) => {
        const cartRes = await tx.query(
          `SELECT c.product_id, c.quantity, p.name, p.price, p.stock, p.is_active
           FROM cart_items c
           JOIN products p ON p.id = c.product_id
           WHERE c.user_id = $1
           ORDER BY c.id ASC`,
          [req.user.id]
        );

        if (cartRes.rows.length === 0) {
          const err = new Error('Your cart is empty. Add items before checking out.');
          err.statusCode = 400;
          throw err;
        }

        let subtotal = 0;
        for (const item of cartRes.rows) {
          if (!item.is_active) {
            const err = new Error(`Product "${item.name}" is no longer available.`);
            err.statusCode = 400;
            throw err;
          }
          if (item.quantity > item.stock) {
            const err = new Error(
              `Insufficient stock for "${item.name}" (${item.stock} remaining).`
            );
            err.statusCode = 400;
            throw err;
          }
          subtotal += Number(item.price) * Number(item.quantity);
        }

        const shippingFee = subtotal >= 100 ? 0 : 9.99;
        const totalAmount = Number((subtotal + shippingFee).toFixed(2));
        const orderNumber = generateOrderNumber();

        const orderRes = await tx.query(
          `INSERT INTO orders (order_number, user_id, status, total_amount, shipping_address, payment_method)
           VALUES ($1, $2, 'pending', $3, $4::jsonb, $5)
           RETURNING id`,
          [orderNumber, req.user.id, totalAmount.toFixed(2), JSON.stringify(cleanAddress), paymentMethod]
        );
        const orderId = orderRes.rows[0].id;

        for (const item of cartRes.rows) {
          await tx.query(
            `INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity)
             VALUES ($1, $2, $3, $4, $5)`,
            [orderId, item.product_id, item.name, Number(item.price).toFixed(2), item.quantity]
          );

          await tx.query(
            `UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2`,
            [item.quantity, item.product_id]
          );
        }

        await tx.query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id]);
        return orderId;
      });

      const fullOrderRes = await db.query(
        `SELECT o.*, u.name AS customer_name, u.email AS customer_email
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = $1`,
        [createdOrderId]
      );
      const [order] = await attachItemsToOrders(db, fullOrderRes.rows);
      res.status(201).json({ order });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      throw err;
    }
  });

  // Admin: update order tracking status
  router.patch('/:id/status', authenticate, requireRole('admin'), async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};

    if (!Number.isInteger(id) || !VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid order ID or status.' });
    }

    try {
      await db.transaction(async (tx) => {
        const curRes = await tx.query('SELECT id, status FROM orders WHERE id = $1', [id]);
        if (curRes.rows.length === 0) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }

        const prevStatus = curRes.rows[0].status;
        if (prevStatus !== 'cancelled' && status === 'cancelled') {
          const itemsRes = await tx.query(
            'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
            [id]
          );
          for (const item of itemsRes.rows) {
            if (item.product_id) {
              await tx.query(
                'UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2',
                [item.quantity, item.product_id]
              );
            }
          }
        }

        await tx.query('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', [
          status,
          id,
        ]);
      });

      const fullOrderRes = await db.query(
        `SELECT o.*, u.name AS customer_name, u.email AS customer_email
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = $1`,
        [id]
      );
      const [order] = await attachItemsToOrders(db, fullOrderRes.rows);
      res.json({ order });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      throw err;
    }
  });

  // Customer (or Admin): cancel a pending order
  router.patch('/:id/cancel', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    try {
      await db.transaction(async (tx) => {
        const curRes = await tx.query('SELECT id, user_id, status FROM orders WHERE id = $1', [id]);
        if (curRes.rows.length === 0) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }
        const orderRow = curRes.rows[0];
        if (req.user.role !== 'admin' && orderRow.user_id !== req.user.id) {
          const err = new Error('Forbidden: you cannot cancel another user’s order.');
          err.statusCode = 403;
          throw err;
        }
        if (orderRow.status !== 'pending') {
          const err = new Error(`Only pending orders can be cancelled (current status: ${orderRow.status}).`);
          err.statusCode = 400;
          throw err;
        }

        const itemsRes = await tx.query(
          'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
          [id]
        );
        for (const item of itemsRes.rows) {
          if (item.product_id) {
            await tx.query(
              'UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2',
              [item.quantity, item.product_id]
            );
          }
        }

        await tx.query("UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1", [
          id,
        ]);
      });

      const fullOrderRes = await db.query(
        `SELECT o.*, u.name AS customer_name, u.email AS customer_email
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = $1`,
        [id]
      );
      const [order] = await attachItemsToOrders(db, fullOrderRes.rows);
      res.json({ order });
    } catch (err) {
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      throw err;
    }
  });

  return router;
}

module.exports = { createOrdersRouter };
