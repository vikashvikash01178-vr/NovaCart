(function () {
  const api = window.NovaCartAPI;

  const ORDER_STEPS = [
    { key: 'pending', label: 'Pending' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'processing', label: 'Processing' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'delivered', label: 'Delivered' },
  ];

  const state = {
    user: null,
    view: 'store',
    adminTab: 'products',
    products: [],
    categories: [],
    filters: { category: 'All', q: '', sort: '' },
    cart: { items: [], itemCount: 0, subtotal: 0 },
    myOrders: [],
    adminOrders: [],
    adminStats: null,
    pendingAction: null,
  };

  const els = {
    navOrdersBtn: document.getElementById('navOrdersBtn'),
    navAdminBtn: document.getElementById('navAdminBtn'),
    mobileOrdersBtn: document.getElementById('mobileOrdersBtn'),
    mobileAdminBtn: document.getElementById('mobileAdminBtn'),
    mobileLogoutBtn: document.getElementById('mobileLogoutBtn'),
    mobileNavToggle: document.getElementById('mobileNavToggle'),
    mobileMenu: document.getElementById('mobileMenu'),

    searchInput: document.getElementById('searchInput'),
    mobileSearchInput: document.getElementById('mobileSearchInput'),
    sortSelect: document.getElementById('sortSelect'),
    categoryPills: document.getElementById('categoryPills'),
    productGrid: document.getElementById('productGrid'),

    storeView: document.getElementById('storeView'),
    ordersView: document.getElementById('ordersView'),
    adminView: document.getElementById('adminView'),
    ordersList: document.getElementById('ordersList'),

    guestActions: document.getElementById('guestActions'),
    userActions: document.getElementById('userActions'),
    userAvatar: document.getElementById('userAvatar'),
    userNameText: document.getElementById('userNameText'),
    userRoleChip: document.getElementById('userRoleChip'),
    openAuthBtn: document.getElementById('openAuthBtn'),
    logoutBtn: document.getElementById('logoutBtn'),

    cartCountBadge: document.getElementById('cartCountBadge'),
    openCartBtn: document.getElementById('openCartBtn'),
    closeCartBtn: document.getElementById('closeCartBtn'),
    cartDrawer: document.getElementById('cartDrawer'),
    cartBackdrop: document.getElementById('cartBackdrop'),
    cartItemsContainer: document.getElementById('cartItemsContainer'),
    freeShippingNote: document.getElementById('freeShippingNote'),
    cartSubtotal: document.getElementById('cartSubtotal'),
    cartShipping: document.getElementById('cartShipping'),
    cartTotal: document.getElementById('cartTotal'),
    checkoutBtn: document.getElementById('checkoutBtn'),

    authModal: document.getElementById('authModal'),
    tabLogin: document.getElementById('tabLogin'),
    tabRegister: document.getElementById('tabRegister'),
    loginForm: document.getElementById('loginForm'),
    registerForm: document.getElementById('registerForm'),
    authError: document.getElementById('authError'),

    checkoutModal: document.getElementById('checkoutModal'),
    checkoutForm: document.getElementById('checkoutForm'),
    checkoutError: document.getElementById('checkoutError'),
    coSubtotal: document.getElementById('coSubtotal'),
    coShipping: document.getElementById('coShipping'),
    coTotal: document.getElementById('coTotal'),

    productModal: document.getElementById('productModal'),
    pmTitle: document.getElementById('pmTitle'),
    pmBody: document.getElementById('pmBody'),

    kpiRevenue: document.getElementById('kpiRevenue'),
    kpiOrders: document.getElementById('kpiOrders'),
    kpiActiveOrders: document.getElementById('kpiActiveOrders'),
    kpiProducts: document.getElementById('kpiProducts'),
    kpiLowStock: document.getElementById('kpiLowStock'),
    adminProductsPanel: document.getElementById('adminProductsPanel'),
    adminOrdersPanel: document.getElementById('adminOrdersPanel'),
    adminAddProductBtn: document.getElementById('adminAddProductBtn'),
    adminProductModal: document.getElementById('adminProductModal'),
    apmTitle: document.getElementById('apmTitle'),
    adminProductForm: document.getElementById('adminProductForm'),
    apError: document.getElementById('apError'),

    toastStack: document.getElementById('toastStack'),
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(n) {
    return `$${Number(n || 0).toFixed(2)}`;
  }

  function showToast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    els.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function openModal(id) {
    document.getElementById(id)?.classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
  }

  async function init() {
    bindEvents();
    const token = api.getToken();
    if (token) {
      try {
        const { user } = await api.me();
        state.user = user;
      } catch {
        api.setToken(null);
      }
    }
    updateAuthUI();
    await loadCatalog();
    if (state.user) {
      await loadCart();
    }
  }

  function updateAuthUI() {
    const u = state.user;
    const isAdmin = u?.role === 'admin';

    els.guestActions.classList.toggle('hidden', Boolean(u));
    els.userActions.classList.toggle('hidden', !u);
    els.navOrdersBtn.classList.toggle('hidden', !u);
    els.mobileOrdersBtn.classList.toggle('hidden', !u);
    els.mobileLogoutBtn.classList.toggle('hidden', !u);
    els.navAdminBtn.classList.toggle('hidden', !isAdmin);
    els.mobileAdminBtn.classList.toggle('hidden', !isAdmin);

    if (u) {
      els.userAvatar.textContent = u.name.trim()[0]?.toUpperCase() || 'U';
      els.userNameText.textContent = u.name;
      els.userRoleChip.textContent = u.role;
      els.userRoleChip.className = `role-chip ${u.role}`;
    } else {
      state.cart = { items: [], itemCount: 0, subtotal: 0 };
      renderCart();
      if (state.view !== 'store') switchView('store');
    }
  }

  async function switchView(view) {
    if ((view === 'orders' || view === 'admin') && !state.user) {
      state.pendingAction = () => switchView(view);
      openModal('authModal');
      return;
    }
    if (view === 'admin' && state.user?.role !== 'admin') {
      showToast('Admin privileges required.', 'error');
      return;
    }

    state.view = view;
    els.storeView.classList.toggle('hidden', view !== 'store');
    els.ordersView.classList.toggle('hidden', view !== 'orders');
    els.adminView.classList.toggle('hidden', view !== 'admin');

    document.querySelectorAll('.nav-tab[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });

    els.mobileMenu.classList.add('hidden');
    els.mobileNavToggle.setAttribute('aria-expanded', 'false');

    if (view === 'orders') await loadMyOrders();
    if (view === 'admin') await loadAdminData();
  }

  // ==================== STOREFRONT ====================
  async function loadCatalog() {
    const { products, categories } = await api.getProducts({
      category: state.filters.category === 'All' ? '' : state.filters.category,
      q: state.filters.q,
      sort: state.filters.sort,
    });
    state.products = products;
    state.categories = ['All', ...categories];
    renderCategories();
    renderProducts();
  }

  function renderCategories() {
    els.categoryPills.innerHTML = state.categories
      .map(
        (cat) =>
          `<button type="button" class="cat-pill ${cat === state.filters.category ? 'active' : ''}" data-category="${escapeHtml(
            cat
          )}">${escapeHtml(cat)}</button>`
      )
      .join('');
  }

  function renderProducts() {
    if (state.products.length === 0) {
      els.productGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No products matched your search or category filter.</div>`;
      return;
    }

    els.productGrid.innerHTML = state.products
      .map((p) => {
        const outOfStock = p.stock <= 0;
        const lowStock = p.stock > 0 && p.stock <= 5;
        const stockText = outOfStock
          ? 'Out of Stock'
          : lowStock
          ? `Only ${p.stock} left`
          : `${p.stock} in stock`;
        const stockClass = outOfStock ? 'out' : lowStock ? 'low' : '';

        return `
          <article class="product-card" data-product-id="${p.id}">
            <div class="product-media view-product-trigger" data-id="${p.id}">
              <img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" loading="lazy" />
              ${p.badge ? `<span class="product-badge">${escapeHtml(p.badge)}</span>` : ''}
            </div>
            <div class="product-body">
              <div class="product-meta-row">
                <span class="product-cat">${escapeHtml(p.category)}</span>
                <span class="stock-label ${stockClass}">${stockText}</span>
              </div>
              <h3 class="product-title view-product-trigger" data-id="${p.id}">${escapeHtml(p.name)}</h3>
              <p class="product-desc">${escapeHtml(p.description)}</p>
              <div class="product-footer">
                <span class="product-price">${money(p.price)}</span>
                <button type="button" class="btn btn-primary btn-sm add-cart-btn" data-id="${p.id}" ${
          outOfStock ? 'disabled' : ''
        }>
                  ${outOfStock ? 'Sold Out' : 'Add to Cart'}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openProductDetail(productId) {
    const p = state.products.find((x) => x.id === productId);
    if (!p) return;
    els.pmTitle.textContent = p.name;
    els.pmBody.innerHTML = `
      <img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" class="pm-img" />
      <div class="product-meta-row" style="margin-bottom:10px">
        <span class="product-cat">${escapeHtml(p.category)}</span>
        <span class="stock-label ${p.stock <= 0 ? 'out' : p.stock <= 5 ? 'low' : ''}">
          ${p.stock <= 0 ? 'Out of Stock' : `${p.stock} available`}
        </span>
      </div>
      <p style="color:var(--text-muted);margin-bottom:16px;font-size:0.94rem">${escapeHtml(p.description)}</p>
      <div class="product-footer">
        <span class="product-price" style="font-size:1.3rem">${money(p.price)}</span>
        <button type="button" class="btn btn-primary add-cart-btn" data-id="${p.id}" ${
      p.stock <= 0 ? 'disabled' : ''
    }>Add to Cart</button>
      </div>
    `;
    openModal('productModal');
  }

  // ==================== CART & CHECKOUT ====================
  async function loadCart() {
    if (!state.user) return;
    state.cart = await api.getCart();
    renderCart();
  }

  function renderCart() {
    const { items, itemCount, subtotal } = state.cart;
    els.cartCountBadge.textContent = itemCount;

    const shipping = subtotal === 0 || subtotal >= 100 ? 0 : 9.99;
    const total = subtotal + shipping;

    els.cartSubtotal.textContent = money(subtotal);
    els.cartShipping.textContent = subtotal === 0 ? '$0.00' : shipping === 0 ? 'FREE' : money(shipping);
    els.cartTotal.textContent = money(total);
    els.checkoutBtn.disabled = items.length === 0;

    if (subtotal >= 100) {
      els.freeShippingNote.textContent = 'Unlocked: Free Standard Shipping!';
    } else {
      const rem = (100 - subtotal).toFixed(2);
      els.freeShippingNote.textContent = `Add $${rem} more to unlock free shipping.`;
    }

    if (items.length === 0) {
      els.cartItemsContainer.innerHTML = `<div class="empty-state">Your cart is empty. Add items from the catalog to get started.</div>`;
      return;
    }

    els.cartItemsContainer.innerHTML = items
      .map(
        (item) => `
        <div class="cart-item" data-product-id="${item.productId}">
          <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" />
          <div>
            <div class="cart-item-title">${escapeHtml(item.name)}</div>
            <div class="cart-item-price">${money(item.price)} each · Line: ${money(item.lineTotal)}</div>
            <div class="qty-controls">
              <button type="button" class="qty-btn cart-dec" data-id="${item.productId}" data-qty="${item.quantity - 1}" aria-label="Decrease quantity">-</button>
              <span>${item.quantity}</span>
              <button type="button" class="qty-btn cart-inc" data-id="${item.productId}" data-qty="${item.quantity + 1}" aria-label="Increase quantity">+</button>
              <button type="button" class="remove-link cart-remove" data-id="${item.productId}">Remove</button>
            </div>
          </div>
        </div>
      `
      )
      .join('');
  }

  async function handleAddToCart(productId) {
    if (!state.user) {
      state.pendingAction = () => handleAddToCart(productId);
      openModal('authModal');
      showToast('Please sign in to add items to your cart.', 'info');
      return;
    }
    try {
      state.cart = await api.addToCart(productId, 1);
      renderCart();
      showToast('Added to cart.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function openCheckoutModal() {
    if (state.cart.items.length === 0) return;
    const subtotal = state.cart.subtotal;
    const shipping = subtotal >= 100 ? 0 : 9.99;
    els.coSubtotal.textContent = money(subtotal);
    els.coShipping.textContent = shipping === 0 ? 'FREE' : money(shipping);
    els.coTotal.textContent = money(subtotal + shipping);
    document.getElementById('shipName').value = state.user?.name || '';
    els.checkoutError.classList.add('hidden');
    els.cartDrawer.classList.add('hidden');
    openModal('checkoutModal');
  }

  // ==================== ORDERS & TRACKING ====================
  async function loadMyOrders() {
    const { orders } = await api.getOrders();
    state.myOrders = orders;
    renderMyOrders();
  }

  function renderOrderTracker(status) {
    if (status === 'cancelled') {
      return `<div class="alert alert-error" style="margin:14px 0">Order Cancelled — Stock has been restored to inventory.</div>`;
    }
    const currentIdx = ORDER_STEPS.findIndex((s) => s.key === status);
    return `
      <div class="tracker" aria-label="Order tracking progress">
        ${ORDER_STEPS.map((step, idx) => {
          let cls = '';
          if (idx < currentIdx || status === 'delivered') cls = 'done';
          else if (idx === currentIdx) cls = 'current';
          return `
            <div class="track-step ${cls}">
              <div class="track-dot">${idx < currentIdx || status === 'delivered' ? '✓' : idx + 1}</div>
              <span class="track-label">${step.label}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderMyOrders() {
    if (state.myOrders.length === 0) {
      els.ordersList.innerHTML = `<div class="empty-state">You have not placed any orders yet.</div>`;
      return;
    }

    els.ordersList.innerHTML = state.myOrders
      .map((o) => {
        const date = new Date(o.createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        const addr = o.shippingAddress || {};
        return `
          <article class="order-card" data-order-id="${o.id}">
            <div class="order-top">
              <div>
                <div class="order-number">${escapeHtml(o.orderNumber)}</div>
                <div class="order-sub">Placed on ${escapeHtml(date)} · Payment: ${escapeHtml(o.paymentMethod.toUpperCase())}</div>
              </div>
              <span class="status-pill ${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>
            </div>

            ${renderOrderTracker(o.status)}

            <div class="order-items-grid">
              ${o.items
                .map(
                  (it) => `
                  <div class="order-item-row">
                    <span>${escapeHtml(it.productName)} &times; ${it.quantity}</span>
                    <strong>${money(it.lineTotal)}</strong>
                  </div>
                `
                )
                .join('')}
            </div>

            <div class="order-bottom">
              <div class="order-sub">
                Ship to: ${escapeHtml(addr.fullName || '')}, ${escapeHtml(addr.street || '')}, ${escapeHtml(addr.city || '')} ${escapeHtml(addr.postalCode || '')}
              </div>
              <div style="display:flex;align-items:center;gap:12px">
                ${
                  o.status === 'pending'
                    ? `<button type="button" class="btn btn-outline btn-sm cancel-order-btn" data-id="${o.id}">Cancel Order</button>`
                    : ''
                }
                <strong style="font-size:1.05rem">Total: ${money(o.totalAmount)}</strong>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ==================== ADMIN PORTAL ====================
  async function loadAdminData() {
    const [prodRes, ordRes] = await Promise.all([
      api.getProducts(),
      api.getOrders({ scope: 'all' }),
    ]);
    state.products = prodRes.products;
    state.adminOrders = ordRes.orders;
    state.adminStats = ordRes.stats;
    renderAdminPortal();
  }

  function renderAdminPortal() {
    const s = state.adminStats || {};
    els.kpiRevenue.textContent = money(s.revenue || 0);
    els.kpiOrders.textContent = s.totalOrders || 0;
    els.kpiActiveOrders.textContent = s.activeOrders || 0;
    els.kpiProducts.textContent = s.totalProducts || state.products.length;
    els.kpiLowStock.textContent = s.lowStockCount || 0;

    els.adminProductsPanel.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.products
              .map(
                (p) => `
              <tr>
                <td><strong>${escapeHtml(p.name)}</strong></td>
                <td>${escapeHtml(p.category)}</td>
                <td>${money(p.price)}</td>
                <td><span class="stock-label ${p.stock <= 0 ? 'out' : p.stock <= 5 ? 'low' : ''}">${p.stock}</span></td>
                <td>
                  <div class="admin-actions-cell">
                    <button type="button" class="btn btn-outline btn-sm admin-edit-prod" data-id="${p.id}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm admin-del-prod" data-id="${p.id}">Delete</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    els.adminOrdersPanel.innerHTML =
      state.adminOrders.length === 0
        ? `<div class="empty-state">No customer orders yet.</div>`
        : `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Tracking Status</th>
            </tr>
          </thead>
          <tbody>
            ${state.adminOrders
              .map(
                (o) => `
              <tr>
                <td><strong>${escapeHtml(o.orderNumber)}</strong></td>
                <td>${escapeHtml(o.customerName || '')}<div class="order-sub">${escapeHtml(o.customerEmail || '')}</div></td>
                <td>${o.items.map((i) => `${escapeHtml(i.productName)} (${i.quantity})`).join(', ')}</td>
                <td><strong>${money(o.totalAmount)}</strong></td>
                <td>
                  <select class="admin-order-status" data-id="${o.id}" aria-label="Status for ${escapeHtml(o.orderNumber)}">
                    ${['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled']
                      .map(
                        (st) =>
                          `<option value="${st}" ${o.status === st ? 'selected' : ''}>${
                            st[0].toUpperCase() + st.slice(1)
                          }</option>`
                      )
                      .join('')}
                  </select>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function openAdminProductModal(product = null) {
    els.apError.classList.add('hidden');
    if (product) {
      els.apmTitle.textContent = 'Edit Product';
      document.getElementById('apId').value = product.id;
      document.getElementById('apName').value = product.name;
      document.getElementById('apCategory').value = product.category;
      document.getElementById('apBadge').value = product.badge || '';
      document.getElementById('apPrice').value = product.price;
      document.getElementById('apStock').value = product.stock;
      document.getElementById('apImage').value = product.imageUrl || '';
      document.getElementById('apDesc').value = product.description || '';
    } else {
      els.apmTitle.textContent = 'Add New Product';
      els.adminProductForm.reset();
      document.getElementById('apId').value = '';
      document.getElementById('apStock').value = '10';
    }
    openModal('adminProductModal');
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    // View navigation
    document.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-view]');
      if (navBtn) {
        switchView(navBtn.dataset.view);
        return;
      }

      const closeTarget = e.target.closest('[data-close-modal]');
      if (closeTarget) {
        closeModal(closeTarget.dataset.closeModal);
        return;
      }

      const addBtn = e.target.closest('.add-cart-btn');
      if (addBtn) {
        handleAddToCart(Number(addBtn.dataset.id));
        return;
      }

      const prodTrigger = e.target.closest('.view-product-trigger');
      if (prodTrigger) {
        openProductDetail(Number(prodTrigger.dataset.id));
      }
    });

    // Mobile drawer
    els.mobileNavToggle.addEventListener('click', () => {
      const hidden = els.mobileMenu.classList.toggle('hidden');
      els.mobileNavToggle.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    });

    // Category filter
    els.categoryPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-pill');
      if (!btn) return;
      state.filters.category = btn.dataset.category;
      loadCatalog();
    });

    // Search & sort
    let searchTimer = null;
    const onSearch = (val) => {
      state.filters.q = val;
      els.searchInput.value = val;
      els.mobileSearchInput.value = val;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadCatalog(), 200);
    };
    els.searchInput.addEventListener('input', (e) => onSearch(e.target.value));
    els.mobileSearchInput.addEventListener('input', (e) => onSearch(e.target.value));
    els.sortSelect.addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      loadCatalog();
    });

    // Cart Drawer
    els.openCartBtn.addEventListener('click', () => els.cartDrawer.classList.remove('hidden'));
    els.closeCartBtn.addEventListener('click', () => els.cartDrawer.classList.add('hidden'));
    els.cartBackdrop.addEventListener('click', () => els.cartDrawer.classList.add('hidden'));

    els.cartItemsContainer.addEventListener('click', async (e) => {
      const qtyBtn = e.target.closest('.qty-btn');
      if (qtyBtn) {
        try {
          state.cart = await api.updateCartQty(Number(qtyBtn.dataset.id), Number(qtyBtn.dataset.qty));
          renderCart();
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }
      const remBtn = e.target.closest('.cart-remove');
      if (remBtn) {
        state.cart = await api.removeFromCart(Number(remBtn.dataset.id));
        renderCart();
      }
    });

    els.checkoutBtn.addEventListener('click', openCheckoutModal);

    // Auth Modal & Forms
    els.openAuthBtn.addEventListener('click', () => openModal('authModal'));

    const switchAuthTab = (tab) => {
      els.authError.classList.add('hidden');
      const isLogin = tab === 'login';
      els.tabLogin.classList.toggle('active', isLogin);
      els.tabRegister.classList.toggle('active', !isLogin);
      els.tabLogin.setAttribute('aria-selected', isLogin ? 'true' : 'false');
      els.tabRegister.setAttribute('aria-selected', isLogin ? 'false' : 'true');
      els.loginForm.classList.toggle('hidden', !isLogin);
      els.registerForm.classList.toggle('hidden', isLogin);
    };
    els.tabLogin.addEventListener('click', () => switchAuthTab('login'));
    els.tabRegister.addEventListener('click', () => switchAuthTab('register'));

    async function completeAuth(authPromise) {
      els.authError.classList.add('hidden');
      try {
        const { token, user } = await authPromise;
        api.setToken(token);
        state.user = user;
        updateAuthUI();
        closeModal('authModal');
        await loadCart();
        showToast(`Welcome, ${user.name}!`, 'success');
        if (state.pendingAction) {
          const fn = state.pendingAction;
          state.pendingAction = null;
          await fn();
        }
      } catch (err) {
        els.authError.textContent = err.message;
        els.authError.classList.remove('hidden');
      }
    }

    els.loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      completeAuth(
        api.login({
          email: document.getElementById('loginEmail').value,
          password: document.getElementById('loginPassword').value,
        })
      );
    });

    els.registerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      completeAuth(
        api.register({
          name: document.getElementById('regName').value,
          email: document.getElementById('regEmail').value,
          password: document.getElementById('regPassword').value,
        })
      );
    });

    const doLogout = () => {
      api.setToken(null);
      state.user = null;
      updateAuthUI();
      showToast('Signed out.', 'info');
    };
    els.logoutBtn.addEventListener('click', doLogout);
    els.mobileLogoutBtn.addEventListener('click', doLogout);

    // Checkout Submit
    els.checkoutForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.checkoutError.classList.add('hidden');
      try {
        const { order } = await api.checkout({
          shippingAddress: {
            fullName: document.getElementById('shipName').value,
            phone: document.getElementById('shipPhone').value,
            street: document.getElementById('shipStreet').value,
            city: document.getElementById('shipCity').value,
            postalCode: document.getElementById('shipPostal').value,
          },
          paymentMethod: document.getElementById('paymentMethod').value,
        });
        closeModal('checkoutModal');
        await Promise.all([loadCart(), loadCatalog()]);
        showToast(`Order ${order.orderNumber} placed!`, 'success');
        await switchView('orders');
      } catch (err) {
        els.checkoutError.textContent = err.message;
        els.checkoutError.classList.remove('hidden');
      }
    });

    // Cancel pending order
    els.ordersList.addEventListener('click', async (e) => {
      const btn = e.target.closest('.cancel-order-btn');
      if (!btn) return;
      try {
        await api.cancelOrder(Number(btn.dataset.id));
        showToast('Order cancelled and stock restored.', 'info');
        await Promise.all([loadMyOrders(), loadCatalog()]);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Admin sub-tabs & CRUD
    document.querySelectorAll('.admin-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.adminTab = tab.dataset.adminTab;
        document.querySelectorAll('.admin-tab').forEach((t) =>
          t.classList.toggle('active', t.dataset.adminTab === state.adminTab)
        );
        els.adminProductsPanel.classList.toggle('hidden', state.adminTab !== 'products');
        els.adminOrdersPanel.classList.toggle('hidden', state.adminTab !== 'orders');
      });
    });

    els.adminAddProductBtn.addEventListener('click', () => openAdminProductModal(null));

    els.adminProductsPanel.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('.admin-edit-prod');
      if (editBtn) {
        const prod = state.products.find((p) => p.id === Number(editBtn.dataset.id));
        if (prod) openAdminProductModal(prod);
        return;
      }
      const delBtn = e.target.closest('.admin-del-prod');
      if (delBtn) {
        try {
          await api.deleteProduct(Number(delBtn.dataset.id));
          showToast('Product deleted.', 'success');
          await Promise.all([loadAdminData(), loadCatalog()]);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });

    els.adminProductForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.apError.classList.add('hidden');
      const id = document.getElementById('apId').value;
      const payload = {
        name: document.getElementById('apName').value,
        category: document.getElementById('apCategory').value,
        badge: document.getElementById('apBadge').value,
        price: Number(document.getElementById('apPrice').value),
        stock: Number(document.getElementById('apStock').value),
        imageUrl: document.getElementById('apImage').value,
        description: document.getElementById('apDesc').value,
      };
      try {
        if (id) {
          await api.updateProduct(id, payload);
          showToast('Product updated.', 'success');
        } else {
          await api.createProduct(payload);
          showToast('Product added to catalog.', 'success');
        }
        closeModal('adminProductModal');
        await Promise.all([loadAdminData(), loadCatalog()]);
      } catch (err) {
        els.apError.textContent = err.message;
        els.apError.classList.remove('hidden');
      }
    });

    els.adminOrdersPanel.addEventListener('change', async (e) => {
      const sel = e.target.closest('.admin-order-status');
      if (!sel) return;
      try {
        await api.updateOrderStatus(Number(sel.dataset.id), sel.value);
        showToast('Order status updated.', 'success');
        await Promise.all([loadAdminData(), loadCatalog()]);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
