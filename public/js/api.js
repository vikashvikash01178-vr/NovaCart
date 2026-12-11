(function (global) {
  const TOKEN_KEY = 'novacart_token';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async function request(url, options = {}) {
    const token = getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const api = {
    getToken,
    setToken,
    register: (payload) =>
      request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
    login: (payload) =>
      request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
    me: () => request('/api/auth/me'),

    getProducts: (params = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, v);
      });
      const q = qs.toString();
      return request(`/api/products${q ? `?${q}` : ''}`);
    },
    createProduct: (payload) =>
      request('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
    updateProduct: (id, payload) =>
      request(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    deleteProduct: (id) => request(`/api/products/${id}`, { method: 'DELETE' }),

    getCart: () => request('/api/cart'),
    addToCart: (productId, quantity = 1) =>
      request('/api/cart', { method: 'POST', body: JSON.stringify({ productId, quantity }) }),
    updateCartQty: (productId, quantity) =>
      request(`/api/cart/${productId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
    removeFromCart: (productId) =>
      request(`/api/cart/${productId}`, { method: 'DELETE' }),

    getOrders: (params = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, v);
      });
      const q = qs.toString();
      return request(`/api/orders${q ? `?${q}` : ''}`);
    },
    checkout: (payload) =>
      request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
    updateOrderStatus: (id, status) =>
      request(`/api/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    cancelOrder: (id) =>
      request(`/api/orders/${id}/cancel`, { method: 'PATCH' }),
  };

  global.NovaCartAPI = api;
})(window);
