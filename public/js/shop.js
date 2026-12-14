// The public shop: lists products with live stock, keeps a cart, and places the order.
// The address is /shop/<slug>. No login is needed.
(function () {
  const slug = decodeURIComponent(location.pathname.split('/')[2] || '').toLowerCase();
  const CART_KEY = 'cart:' + slug;
  const ORDER_KEY = 'lastOrder:' + slug;

  const $ = (id) => document.getElementById(id);
  const money = (n) => 'KSh ' + Number(n).toLocaleString('en-KE');

  let products = [];
  let byId = new Map();
  let cart = load(CART_KEY, {});

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the cart lasts until the page closes */ }
  }

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  async function api(path, options = {}) {
    const res = await fetch('/api' + path, { ...options, headers: { 'Content-Type': 'application/json' } });
    let data = {};
    try { data = await res.json(); } catch { /* no body */ }
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.data = data;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /* ---------- products ---------- */

  const STOCK_TEXT = { in: 'In stock', low: 'Few left', out: 'Sold out' };
  const STOCK_CLASS = { in: 'ok', low: 'low', out: 'out' };
  // soft colour tiles instead of photos, picked from the name so a product keeps its colour
  const TILES = ['#e7f6f3', '#fef3c7', '#e0f2fe', '#fce7f3', '#ede9fe', '#dcfce7', '#ffedd5', '#f1f5f9'];
  function tileColour(name) {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return TILES[h % TILES.length];
  }

  function card(p) {
    const el = make('article', 'product-card' + (p.stock === 'out' ? ' is-out' : ''));
    const art = make('div', 'pc-art');
    art.style.background = tileColour(p.name);
    art.appendChild(make('span', 'pc-letter', p.name.trim().charAt(0).toUpperCase()));
    el.appendChild(art);

    const body = make('div', 'pc-body');
    body.appendChild(make('h3', 'pc-name', p.name));
    const meta = make('div', 'pc-meta');
    meta.appendChild(make('b', 'pc-price', money(p.price)));
    const badgeText = p.stock === 'low' ? `Only ${p.available} left` : STOCK_TEXT[p.stock];
    meta.appendChild(make('span', 'badge ' + STOCK_CLASS[p.stock], badgeText));
    body.appendChild(meta);

    const add = make('button', 'btn btn-block pc-add', p.stock === 'out' ? 'Sold out' : 'Add to cart');
    add.type = 'button';
    add.disabled = p.stock === 'out';
    const inCart = cart[p.id] || 0;
    if (inCart > 0) add.textContent = `In cart (${inCart}) · Add one`;
    if (inCart >= p.available && p.stock !== 'out') {
      add.disabled = true;
      add.textContent = `All ${p.available} are in your cart`;
    }
    add.addEventListener('click', () => {
      setQty(p.id, (cart[p.id] || 0) + 1);
      bump();
    });
    body.appendChild(add);
    el.appendChild(body);
    return el;
  }

  function renderGrid() {
    const grid = $('grid');
    const q = $('q').value.trim().toLowerCase();
    const list = products.filter((p) => p.name.toLowerCase().includes(q));
    grid.replaceChildren(...list.map(card));
    const state = $('state');
    if (products.length === 0) {
      state.textContent = 'This shop has not put anything up for sale yet.';
      state.hidden = false;
    } else if (list.length === 0) {
      state.textContent = `Nothing called "${$('q').value.trim()}" here.`;
      state.hidden = false;
    } else {
      state.hidden = true;
    }
  }

  /* ---------- cart ---------- */

  // never more in the cart than is on the shelf, and nothing that left the shop
  function clampCart() {
    for (const id of Object.keys(cart)) {
      const p = byId.get(Number(id));
      if (!p || p.available <= 0) delete cart[id];
      else if (cart[id] > p.available) cart[id] = p.available;
    }
    save(CART_KEY, cart);
  }

  function setQty(id, qty) {
    const p = byId.get(id);
    if (!p) return;
    if (qty <= 0) delete cart[id];
    else cart[id] = Math.min(qty, p.available);
    save(CART_KEY, cart);
    renderCart();
    renderGrid();
  }

  function cartLines() {
    return Object.entries(cart)
      .map(([id, qty]) => ({ p: byId.get(Number(id)), qty }))
      .filter((l) => l.p);
  }
  const cartTotal = () => cartLines().reduce((sum, l) => sum + l.p.price * l.qty, 0);

  function bump() {
    const btn = $('cart-open');
    btn.classList.remove('bump');
    void btn.offsetWidth;
    btn.classList.add('bump');
  }

  function renderCart() {
    const lines = cartLines();
    const count = lines.reduce((n, l) => n + l.qty, 0);
    $('cart-count').textContent = count;
    $('cart-count').hidden = count === 0;

    const box = $('cart-lines');
    box.replaceChildren(...lines.map(({ p, qty }) => {
      const row = make('div', 'cart-line');
      const thumb = make('span', 'thumb', p.name.trim().charAt(0).toUpperCase());
      thumb.style.background = tileColour(p.name);
      row.appendChild(thumb);
      const info = make('div', 'cl-info');
      info.appendChild(make('b', '', p.name));
      info.appendChild(make('span', 'muted', `${money(p.price)} each`));
      row.appendChild(info);

      const stepper = make('div', 'stepper');
      const minus = make('button', '', '−');
      minus.type = 'button';
      minus.setAttribute('aria-label', `One less ${p.name}`);
      minus.addEventListener('click', () => setQty(p.id, qty - 1));
      const plus = make('button', '', '+');
      plus.type = 'button';
      plus.setAttribute('aria-label', `One more ${p.name}`);
      plus.disabled = qty >= p.available;
      plus.addEventListener('click', () => setQty(p.id, qty + 1));
      stepper.appendChild(minus);
      stepper.appendChild(make('span', 'qty', String(qty)));
      stepper.appendChild(plus);
      row.appendChild(stepper);
      row.appendChild(make('b', 'cl-sum', money(p.price * qty)));
      return row;
    }));
    $('cart-empty').hidden = lines.length > 0;
    $('cart-total').textContent = money(cartTotal());
    $('to-checkout').disabled = lines.length === 0;
    $('pay-total').textContent = money(cartTotal());
    $('pay-btn').textContent = `Pay ${money(cartTotal())} with M-PESA`;
  }

  function openCart(step) {
    $('cart').hidden = false;
    document.body.classList.add('no-scroll');
    showStep(step || 'cart');
  }
  function closeCart() {
    $('cart').hidden = true;
    document.body.classList.remove('no-scroll');
  }
  function showStep(step) {
    $('cart-step').hidden = step !== 'cart';
    $('checkout-step').hidden = step !== 'checkout';
    $('cart-title').textContent = step === 'cart' ? 'Your cart' : 'Checkout';
    if (step === 'checkout') $('c-name').focus();
  }

  $('cart-open').addEventListener('click', () => openCart('cart'));
  $('cart-close').addEventListener('click', closeCart);
  $('cart').addEventListener('click', (e) => { if (e.target === $('cart')) closeCart(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('cart').hidden) closeCart(); });
  $('to-checkout').addEventListener('click', () => showStep('checkout'));
  $('back-to-cart').addEventListener('click', () => showStep('cart'));
  $('q').addEventListener('input', renderGrid);

  /* ---------- checkout ---------- */

  const saved = load('buyer', {});
  $('c-name').value = saved.name || '';
  $('c-phone').value = saved.phone || '';

  $('checkout-step').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('checkout-error');
    err.hidden = true;
    const body = {
      customer_name: $('c-name').value.trim(),
      customer_phone: $('c-phone').value.trim(),
      delivery_note: $('c-note').value.trim(),
      items: cartLines().map((l) => ({ product_id: l.p.id, quantity: l.qty })),
    };
    if (body.customer_name.length < 2) return showError('Enter your name.');
    if (!/^(\+?254|0)?[17]\d{8}$/.test(body.customer_phone.replace(/[\s-]/g, ''))) return showError('Enter an M-PESA number like 0712 345 678.');

    const btn = $('pay-btn');
    btn.disabled = true;
    btn.textContent = 'Placing your order...';
    try {
      const order = await api(`/shop/${encodeURIComponent(slug)}/orders`, { method: 'POST', body: JSON.stringify(body) });
      save('buyer', { name: body.customer_name, phone: body.customer_phone });
      save(ORDER_KEY, { code: order.code, token: order.token });
      location.href = `/order/${order.code}?t=${order.token}`;
    } catch (error) {
      showError(error.message);
      // the stock changed while they were shopping: refresh it and fix the cart
      if (error.status === 409) await loadShop();
      btn.disabled = false;
      renderCart();
    }
  });

  function showError(text) {
    const err = $('checkout-error');
    err.textContent = text;
    err.hidden = false;
  }

  /* ---------- start ---------- */

  async function loadShop() {
    const data = await api('/shop/' + encodeURIComponent(slug));
    products = data.products;
    byId = new Map(products.map((p) => [p.id, p]));
    clampCart();
    return data;
  }

  (async () => {
    try {
      const data = await loadShop();
      document.title = `${data.shop.name} | Restock`;
      $('shop-name').textContent = data.shop.name;
      $('shop-initial').textContent = data.shop.name.trim().charAt(0).toUpperCase();
      $('hero-name').textContent = data.shop.name;
      $('shop-home').href = `/shop/${data.shop.slug}`;
      $('test-banner').hidden = data.payment !== 'test';

      const last = load(ORDER_KEY, null);
      if (last && last.code) {
        $('my-order').href = `/order/${last.code}?t=${last.token}`;
        $('my-order').hidden = false;
      }
      renderGrid();
      renderCart();
    } catch (error) {
      $('hero-name').textContent = error.status === 404 ? 'Shop not found' : 'Could not load the shop';
      $('state').textContent = error.status === 404
        ? 'Check the link you were sent. This shop does not exist.'
        : 'Please check your connection and refresh the page.';
      $('cart-open').hidden = true;
    }
  })();
})();
