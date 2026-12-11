const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const testPassword = crypto.randomBytes(24).toString('base64url');
const testJwtSecret = crypto.randomBytes(32).toString('hex');
const adminEmail = ['admin-', crypto.randomBytes(6).toString('hex'), '@example.test'].join('');
const shopperOneEmail = ['shopper-one-', crypto.randomBytes(6).toString('hex'), '@example.test'].join('');
const shopperTwoEmail = ['shopper-two-', crypto.randomBytes(6).toString('hex'), '@example.test'].join('');
const { createApp } = require('../server');

let instance;
let baseUrl;

async function apiFetch(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('NovaCart E-Commerce API & PostgreSQL Integration', () => {
  before(async () => {
    instance = await createApp({ pgDataDir: ':memory:', port: 0, jwtSecret: testJwtSecret, adminEmail, adminPassword: testPassword });
    await new Promise((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => {
        const addr = instance.server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await instance.close();
  });

  let adminToken;
  let userToken;
  let otherUserToken;
  let createdProductId;
  let createdOrderId;

  it('serves seeded product catalog from PostgreSQL', async () => {
    const res = await apiFetch('/api/products');
    assert.equal(res.status, 200);
    assert.ok(res.data.products.length >= 8);
    assert.ok(res.data.categories.includes('Audio'));
  });

  it('registers users as user role and logs in the bootstrapped admin', async () => {
    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { name: 'Shopper One', email: shopperOneEmail, password: testPassword },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'user');
    userToken = reg.data.token;

    const reg2 = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { name: 'Shopper Two', email: shopperTwoEmail, password: testPassword },
    });
    assert.equal(reg2.status, 201);
    otherUserToken = reg2.data.token;

    const adminLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: testPassword },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;
  });

  it('enforces admin-only RBAC on product management endpoints', async () => {
    const userAttempt = await apiFetch('/api/products', {
      method: 'POST',
      token: userToken,
      body: { name: 'Unauthorized Item', price: 25, category: 'Test', stock: 5 },
    });
    assert.equal(userAttempt.status, 403);

    const adminCreate = await apiFetch('/api/products', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Studio Monitor Stand',
        category: 'Workspace',
        price: 75.0,
        stock: 5,
        description: 'Solid aluminum stand.',
      },
    });
    assert.equal(adminCreate.status, 201);
    createdProductId = adminCreate.data.product.id;

    const adminUpdate = await apiFetch(`/api/products/${createdProductId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { price: 80.0 },
    });
    assert.equal(adminUpdate.status, 200);
    assert.equal(adminUpdate.data.product.price, 80);
  });

  it('manages persistent cart, enforces stock limits, and completes transactional checkout', async () => {
    // Reject exceeding stock
    const overStock = await apiFetch('/api/cart', {
      method: 'POST',
      token: userToken,
      body: { productId: createdProductId, quantity: 99 },
    });
    assert.equal(overStock.status, 400);

    // Add 2 units ($80 * 2 = $160 -> free shipping)
    const added = await apiFetch('/api/cart', {
      method: 'POST',
      token: userToken,
      body: { productId: createdProductId, quantity: 2 },
    });
    assert.equal(added.status, 201);
    assert.equal(added.data.itemCount, 2);
    assert.equal(added.data.subtotal, 160);

    // Checkout
    const checkout = await apiFetch('/api/orders', {
      method: 'POST',
      token: userToken,
      body: {
        shippingAddress: {
          fullName: 'Shopper One',
          phone: '9876543210',
          street: '101 Tech Park',
          city: 'Coimbatore',
          postalCode: '641001',
        },
        paymentMethod: 'upi',
      },
    });
    assert.equal(checkout.status, 201);
    assert.equal(checkout.data.order.status, 'pending');
    assert.equal(checkout.data.order.totalAmount, 160);
    createdOrderId = checkout.data.order.id;

    // Verify cart was cleared & product stock decremented from 5 to 3
    const cartAfter = await apiFetch('/api/cart', { token: userToken });
    assert.equal(cartAfter.data.itemCount, 0);

    const prodAfter = await apiFetch(`/api/products/${createdProductId}`);
    assert.equal(prodAfter.data.product.stock, 3);
  });

  it('enforces order access control, admin status tracking, and cancellation stock restore', async () => {
    // Another user cannot view or cancel Shopper One's order
    const otherView = await apiFetch(`/api/orders/${createdOrderId}`, { token: otherUserToken });
    assert.equal(otherView.status, 403);

    // Regular user cannot update tracking status directly
    const userStatusAttempt = await apiFetch(`/api/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      token: userToken,
      body: { status: 'shipped' },
    });
    assert.equal(userStatusAttempt.status, 403);

    // Admin updates tracking status to shipped
    const adminShip = await apiFetch(`/api/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'shipped' },
    });
    assert.equal(adminShip.status, 200);
    assert.equal(adminShip.data.order.status, 'shipped');

    // User cannot cancel an already-shipped order
    const cancelShipped = await apiFetch(`/api/orders/${createdOrderId}/cancel`, {
      method: 'PATCH',
      token: userToken,
    });
    assert.equal(cancelShipped.status, 400);

    // Admin cancels order -> restores stock back from 3 to 5
    const adminCancel = await apiFetch(`/api/orders/${createdOrderId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'cancelled' },
    });
    assert.equal(adminCancel.status, 200);

    const prodRestored = await apiFetch(`/api/products/${createdProductId}`);
    assert.equal(prodRestored.data.product.stock, 5);

    // Admin deletes test product
    const delProd = await apiFetch(`/api/products/${createdProductId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(delProd.status, 200);
    assert.equal(delProd.data.deleted, true);
  });
});
