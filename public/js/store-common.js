// Shared by every store page: the header and footer, the cart kept on this phone,
// product cards, prices and the flash sale clock.
(function () {
  const STORE = 'restock';
  const CART_KEY = 'cart:' + STORE;
  const ORDERS_KEY = 'orders:' + STORE;
  const ME_KEY = 'customer:' + STORE;

  const CATEGORIES = [
    { slug: 'tvs', name: 'TVs', icon: 'tv' },
    { slug: 'phones', name: 'Phones & Tablets', icon: 'phone' },
    { slug: 'laptops', name: 'Laptops', icon: 'laptop' },
    { slug: 'audio', name: 'Audio & Woofers', icon: 'speaker' },
    { slug: 'accessories', name: 'Phone Stands & Accessories', icon: 'plug' },
  ];

  const ICONS = {
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    cart: 'M3 3h2l2.4 12.2a2 2 0 0 0 2 1.8h8.7a2 2 0 0 0 2-1.6L21 8H6.2M9 21.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM18 21.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
    box: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.3 7L12 12l8.7-5M12 22V12',
    tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
    phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
    laptop: 'M4 5h16v10H4zM2 19h20',
    speaker: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 6h.01',
    plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
    bolt: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z',
    truck: 'M1 4h14v12H1zM15 8h4l3 3v5h-7zM5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
    check: 'M20 6L9 17l-5-5',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    right: 'M9 18l6-6-6-6',
    left: 'M15 18l-6-6 6-6',
    x: 'M18 6L6 18M6 6l12 12',
    minus: 'M5 12h14',
    plus: 'M12 5v14M5 12h14',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
    filter: 'M22 3H2l8 9.5V19l4 2v-8.5L22 3z',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    pin: 'M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
    clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
    whatsapp: 'M3 21l1.6-4.6A8.5 8.5 0 1 1 8 19.6L3 21zM9 8.5c0 3.6 3 6.5 6.5 6.5l1.3-1.6-2-1-1 .8a4.5 4.5 0 0 1-2.5-2.5l.8-1-1-2L9.5 8',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
    home: 'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    mail: 'M4 4h16v16H4zM22 6l-10 7L2 6',
  };

  function icon(name, extra) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon' + (extra ? ' ' + extra : ''));
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name] || '');
    svg.appendChild(path);
    return svg;
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  const money = (n) => 'KSh ' + Number(n || 0).toLocaleString('en-KE');
  const productUrl = (p) => `/p/${p.id}-${p.slug}`;

  /* ---------- the signed-in shopper, kept on this phone ---------- */

  const me = {
    get: () => load(ME_KEY, null),
    token: () => (me.get() || {}).token || null,
    customer: () => (me.get() || {}).customer || null,
    set(session) { save(ME_KEY, session); },
    update(customer) { const s = me.get(); if (s) save(ME_KEY, { ...s, customer }); },
    clear() { try { localStorage.removeItem(ME_KEY); } catch { /* ignore */ } },
  };

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (me.token()) headers.Authorization = 'Bearer ' + me.token();
    const res = await fetch('/api' + path, { ...options, headers });
    let data = {};
    try { data = await res.json(); } catch { /* no body */ }
    // signed out elsewhere (password changed) or the session ran out
    if (res.status === 401 && path.startsWith('/customer/')) me.clear();
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /* ---------- the cart, kept on this phone ---------- */

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the cart lasts until the page closes */ }
  }
  const cart = {
    get: () => load(CART_KEY, {}),
    qty: (id) => Number(cart.get()[id] || 0),
    count: () => Object.values(cart.get()).reduce((a, b) => a + Number(b || 0), 0),
    set(id, qty) {
      const c = cart.get();
      if (qty > 0) c[id] = qty;
      else delete c[id];
      save(CART_KEY, c);
      updateCount();
    },
    // adds up to what is on the shelf; returns false when the cart already holds all of it
    add(p, n = 1) {
      const have = cart.qty(p.id);
      const next = Math.min(have + n, p.available);
      if (next <= have) return false;
      cart.set(p.id, next);
      return true;
    },
    clear() { save(CART_KEY, {}); updateCount(); },
  };
  const orders = {
    list: () => load(ORDERS_KEY, []),
    add(o) { save(ORDERS_KEY, [o, ...orders.list().filter((x) => x.code !== o.code)].slice(0, 10)); },
  };

  function updateCount() {
    const n = cart.count();
    document.querySelectorAll('.cart-count').forEach((c) => {
      c.textContent = n > 99 ? '99+' : String(n);
      c.dataset.n = String(n);
    });
  }

  /* ---------- toast ---------- */

  let toastTimer;
  function toast(message, link) {
    let t = document.querySelector('.toast');
    if (!t) {
      t = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(t);
    }
    t.replaceChildren(el('span', { text: message }), ...(link ? [el('a', { href: link.href, text: link.text })] : []));
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  function addToCart(p, n = 1) {
    if (p.stock === 'out') return false;
    const ok = cart.add(p, n);
    if (ok) {
      toast(`Added to cart: ${p.name}`, { href: '/cart', text: 'View cart' });
      document.querySelectorAll('.cart-link').forEach((c) => {
        c.classList.remove('bump');
        void c.offsetWidth;
        c.classList.add('bump');
      });
    } else {
      toast(`All ${p.available} we have are already in your cart.`);
    }
    return ok;
  }

  /* ---------- product card ---------- */

  function photo(p) {
    if (!p.image) return el('span', { class: 'ph', text: p.brand || p.name.split(' ')[0] });
    const img = el('img', { src: p.image, alt: p.name, loading: 'lazy', width: 300, height: 300 });
    img.addEventListener('error', () => img.replaceWith(el('span', { class: 'ph', text: p.brand || p.name.split(' ')[0] })), { once: true });
    return img;
  }

  function stockText(p) {
    if (p.stock === 'out') return 'Sold out';
    if (p.stock === 'low') return `Only ${p.available} left`;
    return 'In stock';
  }

  // opts.bar: show the "items left" bar of the flash sale
  function card(p, opts = {}) {
    const node = el('article', { class: 'pcard' + (p.stock === 'out' ? ' is-out' : '') });
    const link = el('a', { class: 'pc-link', href: productUrl(p) },
      el('div', { class: 'pc-img' }, photo(p)),
      p.brand && p.brand !== 'Generic' ? el('div', { class: 'pc-brand', text: p.brand }) : null,
      el('div', { class: 'pc-name', text: p.name, title: p.name }),
      el('div', { class: 'pc-price', text: money(p.price) }),
      el('div', { class: 'pc-old', text: p.old_price ? money(p.old_price) : '' }),
    );
    node.appendChild(link);
    if (p.discount > 0) node.appendChild(el('span', { class: 'pc-off', text: `-${p.discount}%` }));
    if (p.flash_ends_at && !opts.bar) node.appendChild(el('span', { class: 'pc-tag', text: 'Flash sale' }));

    if (opts.bar && p.stock !== 'out') {
      link.appendChild(el('div', { class: 'pc-bar' },
        el('div', { class: 't', text: `${p.available} ${p.available === 1 ? 'item' : 'items'} left` }),
        el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${Math.round(p.left_share * 100)}%` })),
      ));
    } else {
      link.appendChild(el('div', { class: 'pc-stock ' + p.stock, text: stockText(p) }));
    }

    if (opts.add !== false) {
      const btn = el('button', { type: 'button', class: 'btn btn-block pc-add', text: p.stock === 'out' ? 'Sold out' : 'Add to cart' });
      btn.disabled = p.stock === 'out';
      btn.addEventListener('click', () => {
        if (addToCart(p)) {
          btn.textContent = 'Added';
          btn.classList.add('added');
          setTimeout(() => { btn.textContent = 'Add to cart'; btn.classList.remove('added'); }, 1400);
        }
      });
      node.appendChild(btn);
    }
    return node;
  }

  /* ---------- flash sale clock ---------- */

  function clock(endsAt, onEnd) {
    const box = el('span', { class: 'clock' });
    const end = new Date(endsAt).getTime();
    const pad = (n) => String(n).padStart(2, '0');
    function tick() {
      let s = Math.max(0, Math.floor((end - Date.now()) / 1000));
      const d = Math.floor(s / 86400); s -= d * 86400;
      const h = Math.floor(s / 3600); s -= h * 3600;
      const m = Math.floor(s / 60); s -= m * 60;
      const parts = d > 0 ? [`${d}d`, `${pad(h)}h`, `${pad(m)}m`, `${pad(s)}s`] : [`${pad(h)}h`, `${pad(m)}m`, `${pad(s)}s`];
      box.replaceChildren(...parts.map((t) => el('b', { text: t })));
      if (end - Date.now() <= 0) { clearInterval(timer); if (onEnd) onEnd(); }
    }
    const timer = setInterval(tick, 1000);
    tick();
    return box;
  }

  /* ---------- header and footer ---------- */

  function header(active) {
    const q = new URLSearchParams(location.search).get('q') || '';
    const head = el('header', { class: 'site-head' },
      el('div', { class: 'topstrip' }, el('div', { class: 'wrap' },
        el('span', {}, icon('box'), 'Live stock: if you can see it, it is on the shelf'),
        el('span', { class: 'hide-sm' }, icon('phone'), 'Pay with M-PESA'),
        el('span', { class: 'hide-sm' }, icon('truck'), 'Track every order'),
        el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'install-btn', hidden: true, onclick: install }, icon('download'), 'Get the app'),
        el('a', { href: '/login.html' }, 'Staff login'),
      )),
      el('div', { class: 'wrap head-main' },
        el('a', { class: 'logo', href: '/', 'aria-label': 'Restock home' }, el('span', { class: 'logo-mark' }, icon('box')), 'Restock'),
        el('form', { class: 'search', action: '/search', role: 'search' },
          icon('search'),
          el('label', { class: 'sr-only', for: 'site-q', text: 'Search the store' }),
          el('input', { id: 'site-q', type: 'search', name: 'q', value: q, placeholder: 'Search TVs, phones, laptops, woofers...', autocomplete: 'off' }),
          el('button', { type: 'submit', text: 'Search' }),
        ),
        el('nav', { class: 'head-links', 'aria-label': 'Your orders and cart' },
          el('a', { class: 'head-link hide-sm', href: me.customer() ? '/account#orders' : '/cart#orders' }, icon('truck'), el('span', { class: 'label', text: 'Track order' })),
          el('a', { class: 'head-link account-link', href: me.customer() ? '/account' : '/signin' }, icon('user'),
            el('span', { class: 'label', text: me.customer() ? 'Hi, ' + me.customer().name.split(' ')[0] : 'Sign in' })),
          el('a', { class: 'head-link cart-link', href: '/cart' }, icon('cart'), el('span', { class: 'label', text: 'Cart' }), el('span', { class: 'cart-count', 'aria-label': 'items in cart' })),
        ),
      ),
      el('nav', { class: 'catbar', 'aria-label': 'Store aisles' }, el('div', { class: 'wrap' },
        CATEGORIES.map((c) => el('a', { href: `/c/${c.slug}`, class: active === c.slug ? 'on' : null }, icon(c.icon), c.name)),
        el('a', { href: '/search?deals=1&sort=discount', class: 'deal-link' + (active === 'deals' ? ' on' : '') }, icon('tag'), 'Deals'),
        el('a', { href: '/search?flash=1', class: 'deal-link' + (active === 'flash' ? ' on' : '') }, icon('bolt'), 'Flash sale'),
      )),
    );
    document.getElementById('site-header').replaceWith(head);
    tabbar(active);
    updateCount();
    showInstall();
  }

  /* ---------- the app bar at the bottom of a phone screen ---------- */

  function tabbar(active) {
    const here = location.pathname;
    const tab = (href, ic, label, on, extra) => el('a', { href, class: 'tab' + (on ? ' on' : '') }, icon(ic), el('span', { text: label }), extra);
    const sheet = el('div', { class: 'aisle-sheet', hidden: true, onclick: (e) => { if (e.target === sheet) sheet.hidden = true; } },
      el('div', { class: 'sheet-card' },
        el('div', { class: 'sheet-head' }, el('b', { text: 'Shop by aisle' }),
          el('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onclick: () => { sheet.hidden = true; } }, icon('x'))),
        CATEGORIES.map((c) => el('a', { href: `/c/${c.slug}` }, icon(c.icon), c.name, icon('right', 'go'))),
        el('a', { href: '/search?deals=1&sort=discount', class: 'deal' }, icon('tag'), 'Deals', icon('right', 'go')),
        el('a', { href: '/search?flash=1', class: 'deal' }, icon('bolt'), 'Flash sale', icon('right', 'go')),
      ));
    const bar = el('nav', { class: 'tabbar', 'aria-label': 'App' },
      tab('/', 'home', 'Home', here === '/'),
      el('button', { type: 'button', class: 'tab' + (CATEGORIES.some((c) => c.slug === active) ? ' on' : ''), onclick: () => { sheet.hidden = false; } },
        icon('grid'), el('span', { text: 'Aisles' })),
      tab('/cart', 'cart', 'Cart', here === '/cart', el('span', { class: 'cart-count' })),
      tab(me.customer() ? '/account' : '/signin', 'user', 'Account', here === '/account' || here === '/signin'),
    );
    document.body.append(bar, sheet);
    document.body.classList.add('has-tabbar');
  }

  /* ---------- the installable web app ---------- */

  let installEvent = null;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  function showInstall() {
    const can = !standalone() && (installEvent || isIos());
    document.querySelectorAll('.install-btn').forEach((b) => { b.hidden = !can; });
  }

  async function install() {
    if (installEvent) {
      installEvent.prompt();
      await installEvent.userChoice.catch(() => null);
      installEvent = null;
      showInstall();
      return;
    }
    // iPhones have no install button for websites: Safari's Share menu does it
    toast('On iPhone: tap Share, then "Add to Home Screen".');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    showInstall();
  });
  window.addEventListener('appinstalled', () => { installEvent = null; showInstall(); });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  /* ---------- footer ---------- */

  // which footer look to draw: ?foot=1|2|3 while we choose (kept on this browser), else 1
  function footStyle() {
    const asked = new URLSearchParams(location.search).get('foot');
    if (['1', '2', '3'].includes(asked)) localStorage.setItem('restock:foot', asked);
    return localStorage.getItem('restock:foot') || '1';
  }

  const nf = (n) => Number(n || 0).toLocaleString('en-KE');

  function footColumns() {
    const track = me.customer() ? '/account#orders' : '/cart#orders';
    return [
      ['Shop', CATEGORIES.map((c) => [c.name, `/c/${c.slug}`])],
      ['Offers', [['Flash sale', '/search?flash=1'], ['Biggest discounts', '/search?deals=1&sort=discount'], ['New arrivals', '/search?sort=new'], ['Best sellers', '/search?sort=popular']]],
      ['Help', [['Track your order', track], ['My account', me.customer() ? '/account' : '/signin'], ['Your cart', '/cart'], ['Staff login', '/login.html']]],
    ].map(([title, links]) => el('div', { class: 'fcol' }, el('h4', { text: title }),
      el('ul', {}, links.map(([t, h]) => el('li', {}, el('a', { href: h, text: t }))))));
  }

  // the "get the app" button works everywhere: it installs where the browser allows it, otherwise it says how
  function appButton(cls, label = 'Get the Restock app') {
    return el('button', { type: 'button', class: cls, onclick: () => (installEvent ? install() : toast(isIos()
      ? 'On iPhone: tap Share, then "Add to Home Screen".'
      : 'Open restock.co.ke in Chrome on your phone, then tap Get the app.')) }, icon('download'), label);
  }

  const toTop = () => el('button', { type: 'button', class: 'to-top', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, 'Back to top', icon('right', 'up'));
  const base = () => el('div', { class: 'wrap foot-base' },
    el('span', { text: `Restock ${new Date().getFullYear()}` }),
    el('span', { text: 'Prices in Kenya shillings. Stock updates live.' }),
    el('span', { class: 'spacer' }), toTop());
  const about = () => el('div', { class: 'f-about' },
    el('a', { class: 'logo', href: '/' }, el('span', { class: 'logo-mark' }, icon('box')), 'Restock'),
    el('p', { text: 'An electronics store with live stock. Every product shows how many are left on the shelf, so you never pay for something we do not have.' }),
    el('div', { class: 'pay-chips' }, el('span', { class: 'mpesa', text: 'M-PESA' }), el('span', { text: 'Pick up' }), el('span', { text: 'Delivery' })));
  const brandLinks = (names) => names.map((b) => el('a', { class: 'f-brand', href: `/brand/${encodeURIComponent(b)}`, text: b }));

  // counts up to the number the first time it comes into view
  function countUp(node, to) {
    const run = () => {
      const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 900); node.textContent = nf(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = nf(to); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold: 0.4 });
    io.observe(node);
  }

  // 1: the live shelf card, link columns, brands and a giant wordmark
  function footShelf(foot) {
    const big = el('b', { class: 'shelf-big', text: '0' });
    const line = el('p', { class: 'shelf-line', text: 'Counting the shelf...' });
    const bars = el('div', { class: 'shelf-bars' });
    const brands = el('div', { class: 'f-brands' });
    foot.append(
      el('div', { class: 'wrap' },
        el('section', { class: 'shelf-card', 'aria-label': 'What is on the shelf now' },
          el('div', { class: 'shelf-now' },
            el('span', { class: 'live' }, el('i'), 'Live'),
            el('div', { class: 'shelf-count' }, big, el('span', { text: 'items on the shelf right now' })),
            line),
          bars,
          el('div', { class: 'shelf-cta' }, appButton('btn btn-white'),
            el('a', { class: 'btn btn-line', href: me.customer() ? '/account#orders' : '/cart#orders' }, icon('truck'), 'Track an order'))),
        el('div', { class: 'f-grid' }, about(), footColumns(), el('div', { class: 'fcol' }, el('h4', { text: 'Top brands' }), brands)),
      ),
      base(),
      el('div', { class: 'f-word', 'aria-hidden': 'true', text: 'Restock' }),
    );
    return (d) => {
      countUp(big, d.units);
      line.textContent = `${d.in_stock} of ${d.products} products in stock, ${d.low} running low, ${d.sold_out} sold out.`;
      const max = Math.max(...d.aisles.map((a) => a.units), 1);
      bars.replaceChildren(...d.aisles.map((a) => el('a', { class: 'shelf-bar', href: `/c/${a.slug}` },
        el('span', { class: 'n', text: a.name }), el('span', { class: 'track' }, el('i', { style: `width:${Math.max(6, Math.round((a.units / max) * 100))}%` })),
        el('b', { text: nf(a.units) }))));
      brands.replaceChildren(...brandLinks(d.brands));
    };
  }

  // 2: the big-store look: a white strip of promises, then dark columns with brands and the app
  function footClassic(foot) {
    const live = el('span', { class: 'live-line' }, el('i'), 'Counting the shelf...');
    const brands = el('ul', { class: 'f-brandlist' });
    const perk = (ic, b, t) => el('div', { class: 'perk' }, el('span', { class: 'ic' }, icon(ic)), el('div', {}, el('b', { text: b }), el('span', { text: t })));
    foot.append(
      el('div', { class: 'perks' }, el('div', { class: 'wrap perks-row' },
        perk('box', 'Live stock', 'If you can see it, it is on the shelf'),
        perk('phone', 'Pay with M-PESA', 'A prompt on your phone, no card needed'),
        perk('pin', 'Pick up or delivery', 'Choose when you check out'),
        perk('truck', 'Track every order', 'Paid, packed, dispatched, delivered'))),
      el('div', { class: 'f2-main' },
        el('div', { class: 'wrap f-grid' },
          el('div', {}, about(), el('div', { class: 'app-card' }, el('span', { class: 'ic' }, icon('phone')),
            el('div', {}, el('b', { text: 'Shop faster with the app' }), el('span', { text: 'One tap from your home screen.' })), appButton('btn btn-white sm'))),
          footColumns(),
          el('div', { class: 'fcol' }, el('h4', { text: 'Brands' }), brands)),
        el('div', { class: 'wrap f2-strip' }, live, el('span', { class: 'spacer' }),
          el('span', { class: 'we' }, 'We accept'), el('span', { class: 'mpesa-badge', text: 'M-PESA' }))),
      base(),
    );
    return (d) => {
      live.replaceChildren(el('i'), `${nf(d.units)} items on the shelf now, across ${d.in_stock} products`);
      brands.replaceChildren(...d.brands.slice(0, 8).map((b) => el('li', {}, el('a', { href: `/brand/${encodeURIComponent(b)}`, text: b }))));
    };
  }

  // 3: big type: the promise, a search box, a moving shelf ticker and the name across the bottom
  function footBig(foot) {
    const ticker = el('div', { class: 'tick-row' });
    foot.append(
      el('div', { class: 'wrap f3-top' },
        el('div', { class: 'f3-say' },
          el('h3', {}, 'If you can see it,', el('br'), 'it is on the ', el('em', { text: 'shelf.' })),
          el('form', { class: 'f3-search', action: '/search', role: 'search' }, icon('search'),
            el('label', { class: 'sr-only', for: 'foot-q', text: 'Search the store' }),
            el('input', { id: 'foot-q', type: 'search', name: 'q', placeholder: 'What are you looking for?', autocomplete: 'off' }),
            el('button', { type: 'submit', text: 'Search' })),
          el('div', { class: 'f3-aisles' }, CATEGORIES.map((c) => el('a', { href: `/c/${c.slug}` }, icon(c.icon), c.name)))),
        el('div', { class: 'f3-cols' }, footColumns().slice(1), el('div', { class: 'fcol' }, el('h4', { text: 'The app' }),
          el('p', { class: 'f3-app', text: 'Add Restock to your home screen and shop in one tap.' }), appButton('btn btn-lime sm', 'Get the app')))),
      el('div', { class: 'f3-ticker', 'aria-hidden': 'true' }, ticker),
      base(),
      el('div', { class: 'f3-word', 'aria-hidden': 'true', text: 'RESTOCK' }),
    );
    return (d) => {
      const bits = [`${nf(d.units)} items on the shelf`, ...d.aisles.map((a) => `${a.name} ${nf(a.units)}`), `${d.low} running low`, ...d.brands];
      const run = () => el('span', { class: 'tick' }, bits.map((b) => el('span', {}, el('i'), b)));
      ticker.replaceChildren(run(), run());
    };
  }

  function footer() {
    const style = footStyle();
    const foot = el('footer', { class: `site-foot f${style}` });
    const fill = { 1: footShelf, 2: footClassic, 3: footBig }[style](foot);
    document.getElementById('site-footer').replaceWith(foot);
    if (standalone()) foot.querySelectorAll('.app-card, .shelf-cta .btn-white, .f3-app, .btn-lime').forEach((n) => { n.hidden = true; });
    const load = () => api('/store/shelf').then(fill).catch(() => {});
    load();
    setInterval(() => { if (!document.hidden) load(); }, 60000);
  }

  window.addEventListener('storage', (e) => { if (e.key === CART_KEY) updateCount(); });

  window.Store = { CATEGORIES, icon, el, money, productUrl, api, cart, orders, me, toast, addToCart, card, clock, header, footer, photo, stockText, updateCount, install };
})();
