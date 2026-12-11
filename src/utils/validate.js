const VALID_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
];

const VALID_PAYMENT_METHODS = ['card', 'upi', 'cod'];

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function validateRegistration({ name, email, password }) {
  const errors = [];
  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
    errors.push('Name must be between 2 and 60 characters.');
  }
  if (!isValidEmail(email)) {
    errors.push('Please enter a valid email address.');
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    errors.push('Password must be at least 6 characters long.');
  }
  return errors;
}

function validateProductInput(data, { partial = false } = {}) {
  const errors = [];

  if (!partial || data.name !== undefined) {
    if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 120) {
      errors.push('Product name must be between 2 and 120 characters.');
    }
  }

  if (!partial || data.price !== undefined) {
    const price = Number(data.price);
    if (!Number.isFinite(price) || price <= 0 || price > 1000000) {
      errors.push('Price must be a positive number.');
    }
  }

  if (!partial || data.category !== undefined) {
    if (typeof data.category !== 'string' || data.category.trim().length < 2 || data.category.trim().length > 40) {
      errors.push('Category must be between 2 and 40 characters.');
    }
  }

  if (data.stock !== undefined) {
    const stock = Number(data.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 100000) {
      errors.push('Stock must be a non-negative whole number.');
    }
  }

  if (data.description !== undefined && data.description !== null) {
    if (typeof data.description !== 'string' || data.description.length > 2000) {
      errors.push('Description must be under 2000 characters.');
    }
  }

  return errors;
}

function validateShippingAddress(addr) {
  const errors = [];
  if (!addr || typeof addr !== 'object') {
    return ['Shipping address is required.'];
  }
  if (!addr.fullName || String(addr.fullName).trim().length < 2) {
    errors.push('Recipient full name is required.');
  }
  if (!addr.phone || String(addr.phone).trim().length < 7) {
    errors.push('Valid contact phone number is required.');
  }
  if (!addr.street || String(addr.street).trim().length < 4) {
    errors.push('Street address is required.');
  }
  if (!addr.city || String(addr.city).trim().length < 2) {
    errors.push('City is required.');
  }
  if (!addr.postalCode || String(addr.postalCode).trim().length < 4) {
    errors.push('Postal / ZIP code is required.');
  }
  return errors;
}

module.exports = {
  VALID_ORDER_STATUSES,
  VALID_PAYMENT_METHODS,
  isValidEmail,
  validateRegistration,
  validateProductInput,
  validateShippingAddress,
};
